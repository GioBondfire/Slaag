import { randomBytes } from "node:crypto";
import { drizzle, sql } from "@slaag/db/orm";
import { Pool } from "pg";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FixedClock } from "../../shared/adapters/fakes/fakes.js";
import type { Db } from "../../shared/adapters/drizzle/types.js";
import type { UserId } from "../../shared/kernel/actor.js";
import { createNotificationsAdapters } from "../adapters/create-notifications-adapters.js";
import { notificationsSenders } from "../adapters/notifications-senders.js";
import { FakeAccountReads, FakeBillingReads, FakeEmailSender, FakeIdentityReads, FakePrepReads, FakePushSender } from "../adapters/outbound/fakes/index.js";
import { createNotificationsApplication } from "../application/notifications-application.js";
import type { NoticeableEvents, NoticeableEventType } from "../domain/catalogue/event-triggers.js";
import { about, ACCOUNT, admin, BRAND, CHILD, childOn, DAY, MINUTE, OWNER, parent, PARTNER, system } from "./harness.js";

/** The real repositories, templates and transactions; the other contexts and the providers are stand-ins. */
describe.skipIf(!process.env.DATABASE_URL)("Notifications on PostgreSQL", () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 20 });
  const db = drizzle(pool) as unknown as Db;
  const senders = notificationsSenders({ brands: new Map([[BRAND, { from: "Slaag <hallo@slaag.test>", replyTo: null, origin: "https://slaag.test" }]]), staff: { from: "Slaag <kantoor@slaag.test>", replyTo: null, origin: "https://office.test" } });
  afterAll(() => pool.end());
  beforeEach(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    await db.execute(sql`do $$ declare t text; begin
      for t in select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'notifications' loop execute 'truncate ' || t || ' cascade'; end loop;
      truncate system.outbox;
    end $$`);
  });

  async function world() {
    const clock = new FixedClock();
    const fakes = { identity: new FakeIdentityReads(), account: new FakeAccountReads(), prep: new FakePrepReads(), billing: new FakeBillingReads(), emailSender: new FakeEmailSender(), pushSender: new FakePushSender() };
    const problems: unknown[] = [];
    const adapters = await createNotificationsAdapters({
      db,
      secrets: { hashKey: randomBytes(32), feedbackTopics: [] },
      sending: { senders, ses: null, push: new Map(), switchedOff: [] },
      clock,
      log: { problem: (what, more) => void problems.push({ what, more }) },
      ...fakes,
    });
    const app = createNotificationsApplication({ ...adapters, random: { next: () => 0 } });
    fakes.account.families.push({ accountId: ACCOUNT, brandId: BRAND, owner: OWNER, parents: [OWNER, PARTNER], children: [CHILD], language: "af" });
    fakes.account.names.set(CHILD, "Anja");
    fakes.identity.addresses.set(OWNER, { address: "owner@example.test", proven: true });
    fakes.identity.addresses.set(PARTNER, { address: "partner@example.test", proven: true });
    fakes.prep.tests.set("a1", { subject: "Wiskunde", title: "Toets 1", date: "2027-02-01" });
    let n = 0;
    const happened = <T extends NoticeableEventType>(type: T, payload: NoticeableEvents[T], eventId = `e${++n}`) => app.forWorker.recordNotice({ actor: system, type, event: { eventId, occurredAt: clock.now(), payload } });
    const send = (lane: "standard" | "push" | "urgent") => app.forWorker.sendDueDeliveries({ actor: system, lane });
    const billing = (noticeId: string, kind: "paymentOverdue" | "feeChanging" = "paymentOverdue") =>
      happened("BillingNoticeDue", { noticeId, accountId: ACCOUNT, brandId: BRAND, kind, ...(kind === "feeChanging" ? { amountCents: 14900, effectiveOn: "2027-03-01" } : {}) });
    return { ...fakes, adapters, app, clock, problems, happened, send, billing, plan: () => app.forWorker.planDueNotices({ actor: system }) };
  }
  const count = async (table: string) => Number((await pool.query(`select count(*) from notifications.${table}`)).rows[0].count);
  const states = async () => (await pool.query("select state, drop_reason from notifications.deliveries order by created_at, id")).rows.map((r) => (r.drop_reason ? `${r.state}:${r.drop_reason}` : r.state));

  it("the same event delivered twice at once, and several planners: one notice, one set of deliveries", async () => {
    const t = await world();
    const added = () => t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "child" }, "same");
    await Promise.all([added(), added(), added()]);
    expect(await count("notices")).toBe(1);
    await Promise.all([t.plan(), t.plan(), t.plan(), t.plan()]);
    expect(await count("deliveries")).toBe(2);
    expect(await count("planning_omissions")).toBe(2);
    expect(t.problems).toEqual([]);
  });

  it("two workers on one lane send each of 500 rows once", async () => {
    const t = await world();
    for (let i = 0; i < 500; i += 10) await Promise.all(Array.from({ length: 10 }, (_, k) => t.billing(`bn_${i + k}`)));
    while ((await t.plan()) > 0);
    const work = async () => {
      while ((await t.send("standard")) > 0);
    };
    await Promise.all([work(), work()]);
    expect(t.emailSender.calls).toHaveLength(500);
    expect(new Set(t.emailSender.calls.map((c) => c.deliveryId)).size).toBe(500);
    expect(new Set(await states())).toEqual(new Set(["sent"]));
    expect(t.problems).toEqual([]);
  }, 60_000);

  it("the outcome of a fee change email and its event commit together", async () => {
    const t = await world();
    await t.billing("fee_1", "feeChanging");
    await t.plan();
    await t.send("standard");
    const { rows } = await pool.query("select type, context, payload from system.outbox");
    expect(rows).toEqual([{ type: "FeeChangeNoticeOutcome", context: "notifications", payload: expect.objectContaining({ noticeId: "fee_1", outcome: "accepted" }) }]);
    expect(t.emailSender.calls[0]?.subject).toMatch(/\S/);
  });

  it("an erasure racing recording, planning and sending leaves nothing", async () => {
    const t = await world();
    for (let round = 0; round < 5; round++) {
      await pool.query("truncate notifications.deleted_accounts");
      await Promise.all([1, 2, 3].map((i) => t.billing(`bn_${round}_${i}`)));
      await t.plan();
      const erase = () => t.app.forWorker.eraseNotificationData({ actor: system, accountId: ACCOUNT, brandId: BRAND, membersLeavingBrand: [OWNER] });
      await Promise.all([t.send("standard"), t.billing(`late_${round}`), t.plan(), erase(), erase()]);
      await t.plan();
      expect(await count("notices")).toBe(0);
      expect(await count("deliveries")).toBe(0);
    }
  });

  it("siblings registering one phone at once both keep it, with the last token; a used-up token goes for both", async () => {
    const t = await world();
    const sibling = "user_sibling" as UserId;
    const register = (deviceId: string, who: UserId, token: string, previousToken?: string, brandId = BRAND) =>
      t.app.forDevices.registerPush({ actor: { ...childOn(deviceId, who), brandId }, installationId: "shared-phone", token, allowed: true, ...(previousToken ? { previousToken } : {}) });
    await Promise.all([register("ld_1", CHILD, "one"), register("ld_2", sibling, "one"), register("ld_1", CHILD, "one"), register("ld_2", sibling, "one")]);
    await register("ld_3", CHILD, "other-brand", undefined, "ander");
    await register("ld_4", "user_stranger" as UserId, "theirs", "a guess");
    await register("ld_1", CHILD, "two", "one");
    expect((await pool.query("select token from notifications.push_registrations where brand_id = 'ander' or user_id = 'user_stranger' order by token")).rows).toEqual([{ token: "other-brand" }, { token: "theirs" }]);
    const rows = () => pool.query("select user_id, token from notifications.push_registrations where brand_id = $1 and user_id <> 'user_stranger' order by user_id", [BRAND]).then((r) => r.rows);
    expect(await rows()).toEqual([
      { user_id: CHILD, token: "two" },
      { user_id: sibling, token: "two" },
    ]);
    await t.app.forWorker.removePushForDevice({ actor: system, linkedDeviceId: "ld_2" });
    expect(await rows()).toHaveLength(1);
  });

  it.each([
    ["the bounce", "doesNotExist", "complaint"],
    ["the complaint", "complaint", "doesNotExist"],
  ] as const)("reports about one address applied at the same moment, %s committing first: it stays blocked, for the full time", async (_, first, second) => {
    const t = await world();
    const early = new Date("2027-01-01T08:00:00Z");
    const late = new Date("2027-01-05T08:00:00Z");
    for (const [a, b] of [[early, late], [late, early]] as const) {
      await pool.query("truncate notifications.blocked_addresses");
      let commit = () => {};
      const mayCommit = new Promise<void>((resolve) => (commit = resolve));
      let written = () => {};
      const hasWritten = new Promise<void>((resolve) => (written = resolve));
      const one = t.adapters.uow.run(async ({ repos }) => {
        await repos.notifications.blockedAddresses.block("hash", first, a);
        written();
        await mayCommit;
      });
      await hasWritten;
      // Reads the table before the first commits, then waits for its row.
      const two = t.adapters.uow.run(({ repos }) => repos.notifications.blockedAddresses.block("hash", second, b));
      await vi.waitFor(async () => expect((await pool.query("select 1 from pg_locks where not granted")).rows).not.toEqual([]));
      commit();
      await Promise.all([one, two]);
      expect((await pool.query("select reason, since, last_reported_at from notifications.blocked_addresses")).rows).toEqual([{ reason: "doesNotExist", since: early, last_reported_at: late }]);
    }
  });

  it("two reports about one address through two workers at once, however they interleave", async () => {
    const t = await world();
    for (let round = 0; round < 20; round++) {
      const at = t.clock.now();
      const entry = { attempt: 1, reason: null, occurredAt: at, addressHash: `hash_${round}` };
      await t.adapters.uow.run(async ({ repos }) => {
        await repos.notifications.feedback.add({ ...entry, reportId: `b_${round}`, deliveryId: `x_${round}`, kind: "permanentBounce" });
        await repos.notifications.feedback.add({ ...entry, reportId: `c_${round}`, deliveryId: `y_${round}`, kind: "complaint" });
      });
      await Promise.all([1, 2].map(() => t.app.forWorker.recordEmailFeedback({ actor: system })));
    }
    expect((await pool.query("select reason, count(*)::int as n from notifications.blocked_addresses group by reason")).rows).toEqual([{ reason: "doesNotExist", n: 20 }]);
  });

  it("an owner who got the account back gets the billing email, once", async () => {
    const t = await world();
    await t.billing("fee_1", "feeChanging");
    await t.plan();
    for (const owner of [PARTNER, OWNER]) {
      t.account.families[0]!.owner = owner;
      await t.send("standard");
    }
    await t.send("standard");
    expect(t.emailSender.calls.map((c) => c.recipient)).toEqual(["owner@example.test"]);
    expect((await states()).sort()).toEqual(["dropped:recipientGone", "sent"]);
    expect((await pool.query("select payload->>'outcome' as outcome from system.outbox")).rows).toEqual([{ outcome: "accepted" }]);
    expect(t.problems).toEqual([]);
  });

  it("an old digest link racing the removal of its User leaves no mute", async () => {
    const t = await world();
    const token = t.adapters.unsubscribeTokens.sign({ userId: OWNER, brandId: BRAND, alertType: "weeklyDigest" });
    const leave = () => t.app.forWorker.eraseNotificationData({ actor: system, accountId: ACCOUNT, brandId: BRAND, membersLeavingBrand: [OWNER, PARTNER] });
    const erase = () => t.app.forWorker.eraseUserNotifications({ actor: system, userId: OWNER });
    for (let round = 0; round < 20; round++) {
      const remove = round % 2 ? leave : erase;
      // Account committed the removal's cause before its event; an answer from before that may still be under way.
      let removing: Promise<void> | undefined;
      t.account.onRead = () => void (removing = remove());
      expect(await t.app.forEmailLinks.muteFromEmail(token)).toBe("muted");
      await removing;
      expect(await count("muted_alerts")).toBe(0);
    }
    t.account.onRead = () => {};
    await t.app.forEmailLinks.muteFromEmail(token);
    expect(await count("muted_alerts")).toBe(1);
  });

  it("reports, blocking, history, the staff list, resending and purging, as on the fakes", async () => {
    const t = await world();
    await t.app.forParentScreens.setMute({ actor: parent(), alertType: "testAdded", channel: "email", muted: true });
    await t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "child" });
    await t.billing("bn_1");
    await t.plan();
    t.emailSender.answer(({ alertType }) => ({ kind: alertType === "paymentOverdue" ? "unknown" : "accepted" }), ({ alertType }) => ({ kind: alertType === "paymentOverdue" ? "unknown" : "accepted" }));
    await t.send("standard");
    expect((await states()).sort()).toEqual(["sent", "unconfirmed"]);
    t.clock.advance(16 * MINUTE);
    await t.app.forWorker.resolveUnconfirmed({ actor: system });

    const failed = await t.app.forBackOffice.failedEssentials({ actor: admin });
    expect(failed.items.map((i) => [i.alertType, i.problems])).toEqual([["paymentOverdue", ["unconfirmed"]]]);
    const deliveryId = failed.items[0]?.deliveries[0]?.deliveryId as string;
    expect(await t.app.forBackOffice.sendAgain({ actor: admin, deliveryId, reason: "parent phoned", confirmedMayRepeat: true })).toEqual({ queued: true });
    await t.send("standard");
    const report = { reportId: "r1", deliveryId, attempt: 2, kind: "permanentBounce" as const, reason: "Permanent/General", occurredAt: t.clock.now(), addressHash: t.adapters.addressHasher.hash("owner@example.test") };
    for (let i = 0; i < 2; i++) await t.adapters.uow.run(({ repos }) => repos.notifications.feedback.add(report));
    expect(await t.app.forWorker.recordEmailFeedback({ actor: system })).toBe(1);
    expect((await t.app.forParentScreens.getPreferences(parent())).emailBlocked).toBe(true);
    expect((await t.app.forBackOffice.failedEssentials({ actor: admin })).items[0]?.problems).toEqual(["bounced"]);
    expect(await t.app.forBackOffice.unblockAddress({ actor: admin, userId: OWNER, reason: "address works again" })).toEqual({ outcome: "unblocked" });

    const { items, next } = await t.app.forBackOffice.deliveryHistory({ actor: admin, accountId: ACCOUNT });
    expect(items).toHaveLength(2);
    expect(next).toBeNull();
    expect(items.flatMap((i) => i.leftOut.map((l) => l.reason)).sort()).toEqual(["muted", "noPhone", "noPhone"]);
    expect(items.flatMap((i) => i.staffActions.map((a) => a.outcome))).toEqual(["queued"]);

    expect(await t.app.forWorker.oldestDue({ actor: system })).toEqual({});
    t.clock.advance(91 * DAY);
    expect(await t.app.forWorker.purgeOldRecords({ actor: system })).toMatchObject({ notices: 1, feedbackReports: expect.any(Number) });
    await t.app.forWorker.eraseUserNotifications({ actor: system, userId: OWNER });
    expect(await count("deliveries")).toBe(0);
    expect(await count("staff_actions")).toBe(0);
    expect(t.problems).toEqual([]);
  });

  it("pages through a long history without gaps or repeats", async () => {
    const t = await world();
    for (let i = 0; i < 120; i += 10) await Promise.all(Array.from({ length: 10 }, (_, k) => t.billing(`bn_${i + k}`)));
    const seen: string[] = [];
    let before: { createdAt: Date; id: string } | null = null;
    do {
      const page: Awaited<ReturnType<typeof t.app.forBackOffice.deliveryHistory>> = await t.app.forBackOffice.deliveryHistory({ actor: admin, accountId: ACCOUNT, before });
      seen.push(...page.items.map((i) => i.noticeId));
      before = page.next;
    } while (before);
    expect(seen).toHaveLength(120);
    expect(new Set(seen).size).toBe(120);
  });

  it("Notifications' own database role reaches its tables and the outbox, and no other context", async () => {
    const client = await pool.connect();
    try {
      await client.query("set role slaag_notifications");
      await client.query("select 1 from notifications.deliveries limit 1");
      await expect(client.query("select 1 from identity.users limit 1")).rejects.toThrow("permission denied");
      await expect(client.query("select 1 from system.outbox limit 1")).rejects.toThrow("permission denied");
    } finally {
      await client.query("reset role");
      client.release();
    }
  });
});
