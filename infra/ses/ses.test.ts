import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as commands from "./commands.js";
import { checkConfig, type SesConfig } from "./config.js";
import { Cloudflare, type DnsRecord, type ExistingRecord, planDns, recordsFor } from "./dns.js";

const example = (name: string) => JSON.parse(readFileSync(new URL(`${name}.example.json`, import.meta.url), "utf8"));
const config: SesConfig = { ...example("production"), accountId: "123456789012", alertEmail: "alerts@slaag.test", serverAddresses: ["198.51.100.7/32"] };
const DKIM = Object.fromEntries([1, 2, 3].flatMap((n) => [[`DkimName${n}`, `t${n}._domainkey.mail.slaag.co.za`], [`DkimValue${n}`, `t${n}.dkim.amazonses.com`]]));
const OUTPUTS = { ...DKIM, ConfigurationSetName: "slaag-production", EventsTopicArn: "arn:topic", MissedReportsUrl: "https://queue", MissedReportsArn: "arn:queue", MailerName: "slaag-production-mailer" };

/** `answers` by "service operation"; everything else answers null. */
function setUp(answers: Record<string, (args: string[]) => unknown> = {}, app: () => Response = () => new Response(null, { status: 403 })) {
  const calls: string[][] = [];
  const said: string[] = [];
  const stack = { StackStatus: "CREATE_COMPLETE", Outputs: Object.entries(OUTPUTS).map(([OutputKey, OutputValue]) => ({ OutputKey, OutputValue })) };
  const all: typeof answers = { "cloudformation describe-stacks": () => ({ Stacks: [stack] }), ...answers };
  const tools: commands.Tools = {
    aws: async (...args) => {
      calls.push(args);
      return all[`${args[0]} ${args[1]}`]?.(args) ?? null;
    },
    cloudflare: null,
    fetch: async () => app(),
    say: (line) => void said.push(line),
    confirm: async () => {},
    sleep: async () => {},
  };
  return { tools, said, called: (operation: string) => calls.filter((c) => c[1] === operation) };
}

describe("the config", () => {
  it("refuses the examples as they are, and names what to fill in", () => {
    expect(() => checkConfig(example("production"))).toThrow(/accountId[\s\S]*alertEmail[\s\S]*serverAddresses/);
    expect(checkConfig(config)).toBe(config);
  });
  it("refuses a region outside the EU, a bare root domain, and staging that may email anyone", () => {
    expect(() => checkConfig({ ...config, region: "us-east-1" })).toThrow(/EU region/);
    expect(() => checkConfig({ ...config, domains: [{ ...config.domains[0], domain: "slaag.co.za" }] })).toThrow(/subdomain/);
    expect(() => checkConfig({ ...config, environment: "staging", onlyTo: [] })).toThrow(/staging must say/);
  });
  it("runs only against the config's account", async () => {
    await expect(commands.checkAccount(config, setUp({ "sts get-caller-identity": () => ({ Account: "999999999999" }) }).tools)).rejects.toThrow(/999999999999/);
  });
});

describe("DNS", () => {
  const wanted = recordsFor(config.domains[0]!, "eu-central-1", DKIM);
  const existing = (records: DnsRecord[]): ExistingRecord[] => records.map((r, i) => ({ ...r, id: `r${i}`, content: r.type === "TXT" ? `"${r.content}"` : r.content }));

  it("changes nothing the second time", () => {
    expect(planDns(wanted, []).changes).toHaveLength(6);
    expect(planDns(wanted, existing(wanted))).toEqual({ changes: [], conflicts: [] });
  });
  it("tightens our own DMARC policy and takes DKIM out of Cloudflare's proxy", () => {
    const strict = recordsFor({ ...config.domains[0]!, dmarc: "reject" }, "eu-central-1", DKIM);
    const now = existing(wanted).map((r) => (r.id === "r0" ? { ...r, proxied: true } : r));
    expect(planDns(strict, now).changes.map((c) => [c.kind, c.record.name])).toEqual([["update", "t1._domainkey.mail.slaag.co.za"], ["update", "_dmarc.mail.slaag.co.za"]]);
  });
  it("leaves unrelated records alone, and changes nothing at all when one is in the way", async () => {
    const name = "bounce.mail.slaag.co.za";
    expect(planDns(wanted, [{ id: "x", type: "TXT", name, content: "google-site-verification=1" }]).conflicts).toEqual([]);
    const methods: string[] = [];
    const api = (async (url: string, init: RequestInit) => {
      methods.push(init.method as string);
      const result = url.includes("dns_records") ? (url.endsWith(name) ? [{ id: "x", type: "MX", name, content: "mx.other.test", priority: 10 }] : []) : [{ id: "z" }];
      return Response.json({ success: true, result });
    }) as unknown as typeof fetch;
    await expect(new Cloudflare("t", api).apply("slaag.co.za", wanted)).rejects.toThrow(/mx\.other\.test/);
    expect(new Set(methods)).toEqual(new Set(["GET"]));
  });
});

describe("the commands", () => {
  it("up: switches SES's own suppression list off, and limits the key to the server", async () => {
    const { tools, called, said } = setUp();
    await commands.up(config, tools);
    expect(JSON.parse(called("put-configuration-set-suppression-options")[0]!.at(-1)!)).toEqual({ ConfigurationSetName: "slaag-production", SuppressedReasons: [] });
    expect(called("deploy")[1]).toContain("ServerAddresses=198.51.100.7/32");
    expect(said.join("\n")).toContain("NOTIFICATIONS_FEEDBACK_TOPICS=arn:topic");
  });
  it("up: clears away a first attempt that failed, and says why a new one fails", async () => {
    const { tools, called } = setUp({
      "cloudformation describe-stacks": () => ({ Stacks: [{ StackStatus: "ROLLBACK_COMPLETE" }] }),
      "cloudformation deploy": () => {
        throw new Error("Failed to create the stack");
      },
      "cloudformation describe-stack-events": () => ({ StackEvents: [{ ResourceStatus: "CREATE_FAILED", LogicalResourceId: "Mailer", ResourceStatusReason: "already exists" }] }),
    });
    await expect(commands.up(config, tools)).rejects.toThrow(/Mailer: already exists/);
    expect(called("delete-stack")).toHaveLength(1);
  });
  it("connect: asks nothing of SNS until the app itself answers", async () => {
    for (const app of [() => new Response(null, { status: 502 }), () => new Response(null, { status: 403, headers: { "cf-mitigated": "challenge" } })]) {
      const { tools, called } = setUp({}, app);
      await expect(commands.connect(config, tools)).rejects.toThrow();
      expect(called("subscribe")).toHaveLength(0);
    }
  });
  it("connect: sets the retries and the queue once the app has confirmed", async () => {
    let asked = 0;
    const { tools, called } = setUp({ "sns subscribe": () => ({ SubscriptionArn: "arn:sub" }), "sns get-subscription-attributes": () => ({ Attributes: { PendingConfirmation: String(asked++ < 2) } }) });
    await commands.connect(config, tools);
    expect(called("set-subscription-attributes").map((c) => c.at(-1))).toEqual(["false", JSON.stringify(commands.DELIVERY_POLICY), '{"deadLetterTargetArn":"arn:queue"}']);
    const { minDelayTarget: min, maxDelayTarget: max, numRetries, numMinDelayRetries, numMaxDelayRetries } = commands.DELIVERY_POLICY.healthyRetryPolicy;
    expect(numMinDelayRetries * min + (numRetries - numMinDelayRetries) * max).toBeLessThanOrEqual(3600);
  });
  it("key: saves the secret for the owner only, never prints it, and makes no key it can't save", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "ses-")), "key");
    const { tools, said, called } = setUp({ "iam list-access-keys": () => ({ AccessKeyMetadata: [] }), "iam create-access-key": () => ({ AccessKey: { AccessKeyId: "AK", SecretAccessKey: "hush" } }) });
    await commands.key(config, tools, file);
    expect(readFileSync(file, "utf8")).toContain("AWS_SECRET_ACCESS_KEY=hush");
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(said.join()).not.toContain("hush");
    await expect(commands.key(config, tools, file)).rejects.toThrow(/exists already/);
    expect(called("create-access-key")).toHaveLength(1);
  });
  it("test: claims nothing about reports while the app isn't connected, and fails when one is refused", async () => {
    let waiting = 0;
    const queue = { "sqs get-queue-attributes": () => ({ Attributes: { ApproximateNumberOfMessages: String(waiting++) } }) };
    const alone = setUp({ ...queue, "sns list-subscriptions-by-topic": () => ({ Subscriptions: [] }) });
    await commands.test(config, alone.tools);
    expect(alone.said.at(-1)).toMatch(/NOT tested/);
    const connected = setUp({ ...queue, "sns list-subscriptions-by-topic": () => ({ Subscriptions: [{ Endpoint: `${config.site}/api/email-feedback`, SubscriptionArn: "arn:sub" }] }) });
    await expect(commands.test(config, connected.tools)).rejects.toThrow(/1 report/);
  });
  it("replay: deletes only what the app took", async () => {
    const statuses = [200, 500];
    const { tools, called } = setUp({ "sqs receive-message": () => ({ Messages: ["a", "b", "c"].map((r) => ({ Body: r, ReceiptHandle: r })) }) }, () => new Response(null, { status: statuses.shift() ?? 500 }));
    await expect(commands.replay(config, tools)).rejects.toThrow(/answered 500 after 1/);
    expect(called("delete-message").map((c) => c.at(-1))).toEqual(["a"]);
  });
});
