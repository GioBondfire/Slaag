import { randomBytes } from "node:crypto";
import { sql } from "@slaag/db/orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyIdentityTables, ORIGINS, PASSWORD, postgresHarness, WEB } from "../../identity/test-support/postgres-harness.js";
import { OutboxRelay } from "../../shared/adapters/drizzle/outbox-relay.js";
import { SYSTEM } from "../../shared/kernel/actor.js";
import { createNotificationsAdapters } from "../adapters/create-notifications-adapters.js";
import { notificationsEventHandlers } from "../adapters/inbound/event-handlers/index.js";
import { startSendingLoops } from "../adapters/inbound/loops/sending-loops.js";
import { notificationsSenders } from "../adapters/notifications-senders.js";
import { FakeEmailSender } from "../adapters/outbound/fakes/index.js";
import { createNotificationsApplication } from "../application/notifications-application.js";

/** The vertical slice: a parent signs up, and the link in the email that goes out works. Only SES is a stand-in. */
describe.skipIf(!process.env.DATABASE_URL)("sign-in emails, end to end", () => {
  let identity: Awaited<ReturnType<typeof postgresHarness>>;
  const email = new FakeEmailSender();
  const printed: string[] = [];
  let relay: OutboxRelay;
  let loops: ReturnType<typeof startSendingLoops>;

  beforeAll(async () => {
    identity = await postgresHarness();
    for (const how of ["log", "warn", "error", "info"] as const) vi.spyOn(console, how).mockImplementation((...a) => void printed.push(a.map(String).join(" ")));
  });
  beforeEach(async () => {
    await emptyIdentityTables(identity.db);
    await identity.db.execute(sql`truncate notifications.notices, notifications.deliveries cascade`);
    email.calls.length = 0;
    const senders = notificationsSenders({ brands: new Map([["slaag", { from: "Slaag <hallo@slaag.test>", replyTo: null, origin: ORIGINS.slaag }]]), staff: { from: "a@slaag.test", replyTo: null, origin: ORIGINS.backOffice } });
    const { forWorker } = createNotificationsApplication(
      await createNotificationsAdapters({ db: identity.db, secrets: { hashKey: randomBytes(32), feedbackTopics: [] }, sending: { senders, ses: null, push: new Map(), switchedOff: [] }, identity: identity.identity.forNotifications, emailSender: email }),
    );
    relay = new OutboxRelay(identity.db, notificationsEventHandlers(forWorker));
    loops = startSendingLoops(forWorker, (what, error) => printed.push(`${what} ${error}`), 20);
  });
  afterEach(() => loops?.stop());
  afterAll(async () => {
    vi.restoreAllMocks();
    await identity?.close();
  });

  async function nextEmail(n: number) {
    // One event per User at a time, in order.
    while ((await relay.relayOnce()).relayed > 0);
    await vi.waitFor(() => expect(email.calls.length).toBe(n), { timeout: 5_000 });
    return email.calls[n - 1]!;
  }
  const tokenIn = (text: string) => decodeURIComponent(/#token=(\S+)/.exec(text)?.[1] ?? "");

  it("sign-up → email → verified; reset → email → new password; and no trace of address or link", async () => {
    const browser = identity.client(WEB);
    const address = "Ouma.Test@example.test";
    expect((await browser.post("/sign-up/email", { name: "Ouer", email: address, password: PASSWORD })).status).toBe("ok");
    const verify = await nextEmail(1);
    expect(verify).toMatchObject({ alertType: "verifyEmail", brandId: "slaag" });
    expect(verify.recipient.toLowerCase()).toBe(address.toLowerCase());
    expect((await browser.post("/verify-email", { token: tokenIn(verify.text) })).status).toBe("ok");

    await browser.post("/request-password-reset", { email: address });
    const reset = await nextEmail(2);
    expect(reset.alertType).toBe("resetPassword");
    expect((await browser.post("/reset-password", { token: tokenIn(reset.text), newPassword: "vyf blou seekoeie swem" })).status).toBe("ok");

    await loops.stop();
    // Identity no longer keeps the address and link either.
    expect((await identity.pool.query("select 1 from identity.pending_email_deliveries")).rowCount).toBe(0);
    const secrets = [address.toLowerCase(), tokenIn(verify.text), tokenIn(reset.text)];
    const { rows: tables } = await identity.pool.query("select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname in ('notifications', 'system')");
    expect(tables.length).toBeGreaterThan(8);
    for (const { t } of tables) {
      const { rows } = await identity.pool.query(`select x::text as row from ${t} x`);
      const text = rows.map((r) => r.row).join("\n").toLowerCase();
      for (const s of secrets) expect(text.includes(s.toLowerCase()), t).toBe(false);
    }
    const log = printed.join("\n").toLowerCase();
    expect(log).toContain("notification");
    for (const s of secrets) expect(log.includes(s.toLowerCase())).toBe(false);
  });

  it("the first administrator gets the link by email", async () => {
    await identity.identity.forWorker.bootstrapFirstAdministrator({ actor: SYSTEM("bootstrap-admin"), email: "admin@example.test", language: "af" });
    const mail = await nextEmail(1);
    expect(mail).toMatchObject({ alertType: "staffInvitation", brandId: null });
    expect(mail.text).toContain(`${ORIGINS.backOffice}/set-password#token=`);
    await loops.stop();
  });
});
