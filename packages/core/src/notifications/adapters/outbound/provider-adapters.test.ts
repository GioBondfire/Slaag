import { createSign, generateKeyPairSync } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import { SESv2ServiceException } from "@aws-sdk/client-sesv2";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ReadyEmail } from "../../application/content/ready-email.js";
import { readNotificationsSecrets, readSendingSettings } from "../notifications-secrets.js";
import { CircuitBreaker } from "./circuit-breaker.js";
import { signedText, type SnsMessage } from "./email-feedback/sns-message.js";
import { SesFeedbackTranslator } from "./email-feedback/ses-feedback-translator.js";
import { SesEmailSender } from "./email-sender/ses-email-sender.js";
import { FakeSteadyClock } from "./fakes/index.js";
import { FcmPushSender } from "./push-sender/fcm-push-sender.js";

const TOPIC = "arn:aws:sns:eu-west-1:123456789012:email-events";
const CERT = "https://sns.eu-west-1.amazonaws.com/SimpleNotificationService-abc.pem";

/** The events as Amazon documents them, signed as SNS signs, with a certificate of our own. */
describe("email reports from SES through SNS", () => {
  let dir: string;
  let key: string;
  let cert: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "sns-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=sns.test", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem")], { stdio: "ignore" });
    key = readFileSync(join(dir, "k.pem"), "utf8");
    cert = readFileSync(join(dir, "c.pem"), "utf8");
  });
  afterAll(() => rmSync(dir, { recursive: true }));

  function signed(over: Partial<SnsMessage> & { event?: unknown } = {}): string {
    const { event, ...rest } = over;
    const message: SnsMessage = { Type: "Notification", MessageId: "m1", TopicArn: TOPIC, Message: JSON.stringify(event ?? {}), Timestamp: "2027-01-10T08:00:00.000Z", SignatureVersion: "2", Signature: "", SigningCertURL: CERT, ...rest };
    message.Signature = createSign(message.SignatureVersion === "1" ? "RSA-SHA1" : "RSA-SHA256").update(signedText(message)).sign(key, "base64");
    return JSON.stringify(message);
  }
  const mail = { timestamp: "2027-01-10T08:00:00.000Z", messageId: "ses-1", destination: ["owner@example.test"], tags: { delivery_id: ["ndel_1"], attempt: ["2"], "ses:configuration-set": ["slaag"] } };
  const fetched: string[] = [];
  const translator = () =>
    new SesFeedbackTranslator([TOPIC], async (url) => {
      fetched.push(url);
      return cert;
    });
  const about = { reportId: "m1", deliveryId: "ndel_1", attempt: 2 };

  it.each([
    ["a send", { eventType: "Send", mail, send: {} }, { kind: "accepted", reason: null, address: null }],
    ["a delivery", { eventType: "Delivery", mail, delivery: { timestamp: "2027-01-10T08:00:02.000Z", recipients: ["owner@example.test"], smtpResponse: "250 ok" } }, { kind: "accepted", reason: null, address: null, occurredAt: new Date("2027-01-10T08:00:02.000Z") }],
    [
      "a permanent bounce",
      { eventType: "Bounce", mail, bounce: { bounceType: "Permanent", bounceSubType: "General", timestamp: "2027-01-10T08:00:03.000Z", bouncedRecipients: [{ emailAddress: "owner@example.test", diagnosticCode: "550 owner@example.test unknown" }] } },
      { kind: "permanentBounce", reason: "Permanent/General", address: "owner@example.test" },
    ],
    ["a temporary bounce", { eventType: "Bounce", mail, bounce: { bounceType: "Transient", bounceSubType: "MailboxFull", timestamp: "2027-01-10T08:00:03.000Z", bouncedRecipients: [{ emailAddress: "owner@example.test" }] } }, { kind: "temporaryBounce", reason: "Transient/MailboxFull", address: null }],
    ["a complaint", { eventType: "Complaint", mail, complaint: { complainedRecipients: [{ emailAddress: "owner@example.test" }], complaintFeedbackType: "abuse", timestamp: "2027-01-10T09:00:00.000Z" } }, { kind: "complaint", reason: "abuse", address: "owner@example.test" }],
    ["a rejection", { eventType: "Reject", mail, reject: { reason: "Bad content" } }, { kind: "rejected", reason: "Bad content", address: null }],
  ])("understands %s", async (_, event, expected) => {
    for (const SignatureVersion of ["1", "2"] as const) expect(await translator().translate(signed({ event, SignatureVersion }))).toEqual([expect.objectContaining({ ...about, ...expected })]);
  });

  it("takes a not-spam report, which undoes a wrong spam mark, as no complaint", async () => {
    const complaint = { complainedRecipients: [{ emailAddress: "owner@example.test" }], complaintFeedbackType: "not-spam", timestamp: "2027-01-10T09:00:00.000Z" };
    expect(await translator().translate(signed({ event: { eventType: "Complaint", mail, complaint } }))).toEqual([]);
  });

  it("ignores opens and events that aren't ours, without refusing them", async () => {
    expect(await translator().translate(signed({ event: { eventType: "Open", mail } }))).toEqual([]);
    expect(await translator().translate(signed({ event: { eventType: "Send", mail: { ...mail, tags: {} } } }))).toEqual([]);
  });

  it("refuses anything forged, before fetching what it points to", async () => {
    const event = { eventType: "Send", mail };
    const tampered = JSON.stringify({ ...JSON.parse(signed({ event })), Message: JSON.stringify({ ...event, eventType: "Complaint" }) });
    expect(await translator().translate(tampered)).toBeNull();
    fetched.length = 0;
    for (const raw of [
      "not json",
      "{}",
      signed({ event, TopicArn: "arn:aws:sns:eu-west-1:999999999999:theirs" }),
      signed({ event, SigningCertURL: "https://evil.test/cert.pem" }),
      signed({ event, SigningCertURL: "http://sns.eu-west-1.amazonaws.com/a.pem" }),
      signed({ event, SigningCertURL: "https://sns.eu-west-1.amazonaws.com.evil.test/a.pem" }),
      signed({ event, SigningCertURL: "https://sns.us-east-1.amazonaws.com/a.pem" }),
    ])
      expect(await translator().translate(raw)).toBeNull();
    expect(fetched).toEqual([]);
  });

  it("confirms only our own topic's subscription, at SNS only", async () => {
    const confirm = (SubscribeURL: string) => signed({ Type: "SubscriptionConfirmation", Token: "t", SubscribeURL });
    fetched.length = 0;
    expect(await translator().translate(confirm("https://evil.test/"))).toBeNull();
    expect(fetched).toEqual([CERT]);
    const url = "https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription&Token=t";
    expect(await translator().translate(confirm(url))).toEqual([]);
    expect(fetched).toContain(url);
  });
});

describe("the SES sender", () => {
  const senders = { of: (b: string | null) => (b === null ? { from: "Slaag <office@slaag.test>", replyTo: null } : { from: "Slaag <hallo@slaag.test>", replyTo: "help@slaag.test" }), originOf: () => "" } as never;
  const email = new ReadyEmail("slaag", "user:u1", "owner@example.test", { subject: "S", html: "<p>H</p>", text: "T" }, "https://slaag.test/api/email/unsubscribe?token=tok");
  const aboutIt = { deliveryId: "ndel_1", attempt: 2, alertType: "weeklyDigest" } as const;
  const failing = (err: unknown) => new SesEmailSender({ region: "eu-west-1", configurationSet: "slaag" }, senders, new FakeSteadyClock(), { send: async () => Promise.reject(err) } as never);
  const ses = (name: string, httpStatusCode: number) => new SESv2ServiceException({ name, $fault: httpStatusCode < 500 ? "client" : "server", $metadata: { httpStatusCode }, message: "owner@example.test" });

  it("sends once, tagged with our delivery ID, with the one-click headers", async () => {
    const sent: { input: Record<string, unknown> }[] = [];
    const sender = new SesEmailSender({ region: "eu-west-1", configurationSet: "slaag" }, senders, new FakeSteadyClock(), { send: async (c: never) => void sent.push(c) } as never);
    expect(await sender.send(email, aboutIt)).toEqual({ kind: "accepted" });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.input).toMatchObject({
      FromEmailAddress: "Slaag <hallo@slaag.test>",
      ReplyToAddresses: ["help@slaag.test"],
      Destination: { ToAddresses: ["owner@example.test"] },
      ConfigurationSetName: "slaag",
      EmailTags: [{ Name: "delivery_id", Value: "ndel_1" }, { Name: "attempt", Value: "2" }],
      Content: { Simple: { Headers: [{ Name: "List-Unsubscribe", Value: "<https://slaag.test/api/email/unsubscribe?token=tok>" }, { Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" }] } },
    });
  });

  it.each([
    [ses("MessageRejected", 400), { kind: "refused", reason: "MessageRejected" }],
    [ses("TooManyRequestsException", 429), { kind: "tryAgain" }],
    [ses("AccountSuspendedException", 400), { kind: "tryAgain" }],
    [ses("ServiceUnavailable", 503), { kind: "tryAgain" }],
    [ses("InternalFailure", 500), { kind: "unknown" }],
    [Object.assign(new Error("x"), { code: "ECONNREFUSED" }), { kind: "tryAgain" }],
    [new Error("fetch failed", { cause: Object.assign(new Error("x"), { code: "ENOTFOUND" }) }), { kind: "tryAgain" }],
    [Object.assign(new Error("x"), { code: "ECONNRESET" }), { kind: "unknown" }],
    [new DOMException("timed out", "TimeoutError"), { kind: "unknown" }],
  ])("%s → what is really known", async (err, outcome) => expect(await failing(err).send(email, aboutIt)).toEqual(outcome));

  it("holds an email that can't be printed or stored", () => {
    expect(`${email} ${inspect(email)}`).not.toContain("example.test");
    expect(() => JSON.stringify({ email })).toThrow();
  });
});

describe("the FCM sender", () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const account = { projectId: "slaag-app", clientEmail: "push@slaag-app.test", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }) as string };
  const message = { noticeId: "notice_1", brandId: "slaag", token: "device", alertType: "sessionCompleted", title: "Anja is klaar", body: "Wiskunde: 78%", opens: { screen: "prepSession", reference: "s1" }, expiresAt: new Date(Date.now() + 600_000) } as const;
  function sender(answer: () => Response | Promise<Response>) {
    const calls: { url: string; init: RequestInit }[] = [];
    const push = new FcmPushSender(new Map([["slaag", account]]), new FakeSteadyClock(), (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return url.startsWith("https://oauth2.googleapis.com/") ? Response.json({ access_token: "access", expires_in: 3599 }) : answer();
    }) as typeof fetch);
    return { push, calls };
  }
  const error = (status: number, errorCode: string, headers = {}) => Response.json({ error: { code: status, status: "X", details: [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode }] } }, { status, headers });

  it("sends visible text, hidden on a locked phone, and nothing but a reference besides (N29)", async () => {
    const { push, calls } = sender(() => Response.json({ name: "projects/slaag-app/messages/1" }));
    expect(await push.send(message)).toEqual({ kind: "accepted" });
    await push.send(message);
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/token", "/v1/projects/slaag-app/messages:send", "/v1/projects/slaag-app/messages:send"]);
    const body = JSON.parse(calls[1]?.init.body as string);
    expect(body.message).toMatchObject({ token: "device", notification: { title: "Anja is klaar", body: "Wiskunde: 78%" }, data: { screen: "prepSession", reference: "s1" }, android: { notification: { tag: "notice_1", channel_id: "sessionCompleted", visibility: "PRIVATE" } } });
    expect(Object.keys(body.message.data)).toEqual(["screen", "reference"]);
    expect(Number.parseInt(body.message.android.ttl, 10)).toBeGreaterThan(590);
  });

  it.each([
    [() => error(404, "UNREGISTERED"), { kind: "addressGone" }],
    [() => error(403, "SENDER_ID_MISMATCH"), { kind: "addressGone" }],
    [() => error(400, "INVALID_ARGUMENT"), { kind: "refused", reason: "INVALID_ARGUMENT" }],
    [() => error(429, "QUOTA_EXCEEDED", { "retry-after": "60" }), { kind: "tryAgain", retryAfterMs: 60_000 }],
    [() => error(503, "UNAVAILABLE"), { kind: "tryAgain" }],
    [() => error(500, "INTERNAL"), { kind: "unknown" }],
    [() => Promise.reject(new Error("socket hang up")), { kind: "unknown" }],
  ])("answer %#", async (answer, outcome) => expect(await sender(answer).push.send(message)).toEqual(outcome));

  it("a brand without a Firebase project is refused at once", async () => {
    const { push, calls } = sender(() => new Response());
    expect(await push.send({ ...message, brandId: "ander" })).toEqual({ kind: "refused", reason: "noPushProject" });
    expect(calls).toEqual([]);
  });
});

describe("the circuit breaker", () => {
  it("opens after five failures in a minute, lets one through after another minute, and closes on success", () => {
    const clock = new FakeSteadyClock();
    const breaker = new CircuitBreaker(clock);
    for (let i = 0; i < 4; i++) breaker.record({ kind: "tryAgain" });
    breaker.record({ kind: "refused", reason: "x" }); // the provider works
    for (let i = 0; i < 4; i++) breaker.record({ kind: "unknown" });
    expect(breaker.health()).toBe("up");
    breaker.record({ kind: "unknown" });
    expect(breaker.health()).toBe("down");
    clock.advance(60_000);
    expect(breaker.health()).toBe("halfOpen");
    breaker.record({ kind: "tryAgain" });
    expect(breaker.health()).toBe("down");
    clock.advance(60_000);
    breaker.record({ kind: "accepted" });
    expect(breaker.health()).toBe("up");
  });
});

describe("the settings", () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  const senders = JSON.stringify({});
  it("a missing or wrong one stops the start, by name and never by value", () => {
    expect(() => readNotificationsSecrets({ NOTIFICATIONS_HASH_KEY: "c2hvcnQ=" } as never)).toThrow(/^NOTIFICATIONS_HASH_KEY/);
    expect(readNotificationsSecrets({ NOTIFICATIONS_HASH_KEY: key, NOTIFICATIONS_FEEDBACK_TOPICS: `${TOPIC}` } as never).feedbackTopics).toEqual([TOPIC]);
    expect(() => readSendingSettings({ NOTIFICATIONS_SENDERS: senders } as never)).toThrow(/NOTIFICATIONS_EMAIL_MODE/);
    expect(() => readSendingSettings({ NOTIFICATIONS_EMAIL_MODE: "send", NOTIFICATIONS_SES_REGION: "eu-west-1", NOTIFICATIONS_SES_CONFIGURATION_SET: "x" } as never)).toThrow(/NOTIFICATIONS_FEEDBACK_TOPICS/);
  });
});
