import { describe, expect, it } from "vitest";
import { plainRenderer } from "../../adapters/outbound/fakes/index.js";
import { ACCOUNT, admin, BRAND, DAY, HOUR, MINUTE, notificationsHarness, OWNER, parent, PARTNER, system } from "../harness.js";

const verify = (deliveryId: string) => ({ deliveryId, brandId: BRAND, language: "en" });

describe("a sign-in email", () => {
  it("goes out once, however often its event comes, and Identity may then delete the address", async () => {
    const t = notificationsHarness();
    t.hold("ed_1");
    await t.happened("EmailVerificationRequested", verify("ed_1"), { eventId: "same" });
    await t.happened("EmailVerificationRequested", verify("ed_1"), { eventId: "same" });
    await t.work();
    await t.work();
    expect(t.email.calls).toHaveLength(1);
    expect(t.email.calls[0]).toMatchObject({ recipient: "ed_1@example.test", brandId: BRAND, attempt: 1, unsubscribeAddress: null });
    expect(t.email.calls[0]?.text).toContain('"language":"en"');
    expect(t.identity.finished).toEqual([{ deliveryId: "ed_1", result: "sent" }]);
  });

  it("isn't sent once a newer link replaced it (I63)", async () => {
    const t = notificationsHarness();
    t.hold("ed_1", "resetPassword");
    t.hold("ed_2", "resetPassword");
    await t.happened("PasswordResetRequested", verify("ed_1"));
    t.email.answer({ kind: "tryAgain" });
    await t.work();
    t.identity.held.delete("ed_1");
    await t.happened("PasswordResetRequested", verify("ed_2"));
    t.clock.advance(5 * MINUTE);
    await t.work();
    expect(t.email.calls.map((c) => c.recipient)).toEqual(["ed_1@example.test", "ed_2@example.test"]);
    expect(t.states()).toEqual(["dropped:noLongerTrue", "sent"]);
  });

  it("waits while Identity can't answer, and is listed for staff once it is stale", async () => {
    const t = notificationsHarness();
    t.hold("ed_1");
    await t.happened("EmailVerificationRequested", verify("ed_1"));
    await t.plan();
    t.identity.unreachable = true;
    for (let i = 0; i < 6; i++) {
      await t.work();
      t.clock.advance(10 * MINUTE);
    }
    expect(t.deliveries()[0]).toMatchObject({ state: "pending", attempts: 0, readFailures: 6 });
    t.clock.advance(DAY);
    t.identity.unreachable = false;
    await t.work();
    expect(t.email.calls).toHaveLength(0);
    expect((await t.app.forBackOffice.failedEssentials({ actor: admin })).items[0]?.problems).toEqual(["tooLate"]);
  });

  it("whose provider keeps failing is given up after 24 hours, with a person to look at it", async () => {
    const t = notificationsHarness();
    t.hold("ed_1");
    await t.happened("EmailVerificationRequested", verify("ed_1"));
    t.email.usually = () => ({ kind: "tryAgain" });
    for (let i = 0; i < 150; i++) {
      await t.work();
      t.clock.advance(10 * MINUTE);
    }
    expect(t.states()).toEqual(["failed"]);
    expect(t.email.calls.length).toBeGreaterThan(10);
    expect(t.identity.finished).toEqual([{ deliveryId: "ed_1", result: "failedForGood" }]);
    const [failed] = (await t.app.forBackOffice.failedEssentials({ actor: admin })).items;
    expect(failed?.problems).toEqual(["failed"]);
    const again = await t.app.forBackOffice.sendAgain({ actor: admin, deliveryId: failed?.deliveries[0]?.deliveryId ?? "", reason: "parent phoned" });
    expect(again).toEqual({ queued: false, reason: "error.notification.ask_for_new_email" });
  });

  it("that bounced: listed, unblocked by staff on the record, and the next one arrives (N34)", async () => {
    const t = notificationsHarness();
    t.identity.addresses.set(OWNER, { address: "new@example.test", proven: false });
    t.hold("ed_1", "verifyEmail", "New@example.test");
    await t.happened("EmailVerificationRequested", verify("ed_1"));
    await t.work();
    const { id } = t.deliveries()[0]!;
    await t.report({ reportId: "r1", deliveryId: id, kind: "permanentBounce", occurredAt: t.clock.now(), address: "new@example.test" });
    await t.settle();
    expect((await t.app.forBackOffice.failedEssentials({ actor: admin })).items[0]?.problems).toEqual(["bounced"]);

    t.hold("ed_2", "verifyEmail", "new@example.test");
    await t.happened("EmailVerificationRequested", verify("ed_2"));
    await t.work();
    expect(t.states()[1]).toBe("dropped:blockedAddress");
    expect(await t.app.forBackOffice.unblockAddress({ actor: admin, userId: OWNER, reason: "mailbox was full" })).toEqual({ outcome: "unblocked" });
    expect(await t.app.forBackOffice.unblockAddress({ actor: admin, userId: OWNER, reason: "mailbox was full" })).toEqual({ outcome: "wasNotBlocked" });
    t.hold("ed_3", "verifyEmail", "new@example.test");
    await t.happened("EmailVerificationRequested", verify("ed_3"));
    await t.work();
    expect(t.email.calls).toHaveLength(2);
  });
});

describe("a message that goes stale while it is prepared", () => {
  it.each([
    ["during the rendering", "render"],
    ["just after it was marked as going out", "mark"],
  ])("%s: not sent, on record as stale, address released", async (_, when) => {
    const t = notificationsHarness({
      renderer: {
        ...plainRenderer,
        email: async (...args) => {
          if (when === "render") t.clock.advance(40_000);
          return plainRenderer.email(...args);
        },
      },
    });
    t.hold("ed_1", "resetPassword");
    await t.happened("PasswordResetRequested", { deliveryId: "ed_1", brandId: BRAND, language: "af" });
    await t.plan();
    t.clock.advance(HOUR - 30_000);
    const run = t.deps.uow.run.bind(t.deps.uow);
    let marked = false;
    t.deps.uow.run = async (work) => {
      const result = await run(work);
      if (when === "mark" && !marked && t.deliveries()[0]?.state === "dispatching") {
        marked = true;
        t.clock.advance(40_000);
      }
      return result;
    };
    await t.app.forWorker.sendDueDeliveries({ actor: system, lane: "urgent" });
    // Found before the mark, it ends there and then; found after it, the next check ends it.
    expect(t.states()).toEqual([when === "render" ? "dropped:stale" : "pending"]);
    await t.app.forWorker.sendDueDeliveries({ actor: system, lane: "urgent" });
    expect(t.email.calls).toEqual([]);
    expect(t.states()).toEqual(["dropped:stale"]);
    expect(t.deliveries()[0]?.attempts).toBe(0);
    expect(t.identity.finished).toEqual([{ deliveryId: "ed_1", result: "failedForGood" }]);
  });
});

describe("when nobody knows whether it went out (N6, N22, N23)", () => {
  it("a sign-in email is sent again after two minutes; a billing email never by itself", async () => {
    const t = notificationsHarness();
    t.hold("ed_1");
    t.email.usually = () => ({ kind: "unknown" });
    await t.happened("EmailVerificationRequested", verify("ed_1"));
    await t.billingNotice();
    await t.work();
    expect(t.states()).toEqual(["unconfirmed", "unconfirmed"]);
    t.email.usually = () => ({ kind: "accepted" });
    t.clock.advance(2 * MINUTE + 1);
    await t.settle();
    t.clock.advance(MINUTE);
    await t.work();
    expect(t.email.calls.filter((c) => c.alertType === "verifyEmail")).toHaveLength(2);
    t.clock.advance(15 * MINUTE);
    await t.settle();
    await t.work();
    expect(t.email.calls.filter((c) => c.alertType === "paymentOverdue")).toHaveLength(1);
    expect((await t.app.forBackOffice.failedEssentials({ actor: admin })).items.map((i) => i.problems)).toEqual([["unconfirmed"]]);
  });

  it("the provider's report settles it, before or after the wait, and staff can't send a second", async () => {
    const t = notificationsHarness();
    t.email.usually = () => ({ kind: "unknown" });
    await t.billingNotice("paymentOverdue", "bn_1");
    await t.billingNotice("subscriptionReactivated", "bn_2");
    await t.work();
    const [first, second] = t.deliveries();
    await t.report({ reportId: "r1", deliveryId: first!.id, kind: "accepted", occurredAt: t.clock.now() });
    t.clock.advance(16 * MINUTE);
    await t.settle();
    expect(t.states()).toEqual(["sent", "failed"]);
    await t.report({ reportId: "r2", deliveryId: second!.id, kind: "accepted", occurredAt: t.clock.now() });
    // Still unprocessed in the inbox: the resend finds it all the same.
    expect(await t.app.forBackOffice.sendAgain({ actor: admin, deliveryId: second!.id, reason: "parent phoned" })).toEqual({ queued: false, reason: "error.notification.already_accepted" });
    expect(t.states()).toEqual(["sent", "sent"]);
    expect(t.email.calls).toHaveLength(2);
  });

  it("the report arrives before the answer and the worker dies: one call, sent, address released", async () => {
    const t = notificationsHarness();
    t.hold("ed_1");
    await t.happened("EmailVerificationRequested", verify("ed_1"));
    t.email.answer(async ({ deliveryId }) => {
      await t.report({ reportId: "r1", deliveryId, kind: "accepted", occurredAt: t.clock.now() });
      t.clock.advance(2 * MINUTE); // the lease ends: this worker's result no longer counts
      return { kind: "unknown" };
    });
    await t.work();
    expect(t.states()).toEqual(["dispatching"]);
    await t.settle();
    await t.work();
    expect(t.states()).toEqual(["sent"]);
    expect(t.email.calls).toHaveLength(1);
    expect(t.identity.finished).toEqual([{ deliveryId: "ed_1", result: "sent" }]);
  });

  it("a worker paused past its lease sends nothing once another has taken over", async () => {
    const t = notificationsHarness();
    await t.billingNotice();
    await t.plan();
    const [claim] = await t.app.forWorker.claimDueDeliveries({ actor: system, lane: "standard", limit: 1 });
    let paused = true;
    t.account.onRead = async () => {
      if (!paused) return;
      paused = false;
      t.clock.advance(61_000);
      await t.settle();
      await t.app.forWorker.sendDueDeliveries({ actor: system, lane: "standard" });
    };
    await t.app.forWorker.sendClaimed(claim!);
    expect(t.email.calls).toHaveLength(1);
    expect(t.states()).toEqual(["sent"]);
  });

  it("too little time left after marking: nothing is sent, and it goes back in the queue", async () => {
    const t = notificationsHarness();
    await t.billingNotice();
    await t.plan();
    const run = t.deps.uow.run.bind(t.deps.uow);
    t.deps.uow.run = async (work) => {
      const result = await run(work);
      if (t.deliveries()[0]?.state === "dispatching") t.steadyClock.advance(45_000);
      return result;
    };
    await t.app.forWorker.sendDueDeliveries({ actor: system, lane: "standard" });
    expect(t.email.calls).toHaveLength(0);
    expect(t.deliveries()[0]).toMatchObject({ state: "pending", attempts: 0, maybeSent: false });
  });

  it("an acceptance counts even if the claim ran out meanwhile", async () => {
    const t = notificationsHarness();
    await t.billingNotice();
    t.email.answer(() => {
      t.clock.advance(2 * MINUTE);
      return { kind: "accepted" };
    });
    await t.work();
    expect(t.states()).toEqual(["sent"]);
  });
});

describe("billing emails (N24, N25, N33)", () => {
  it("one per notice ID, to the owner only; a new episode gets its own", async () => {
    const t = notificationsHarness();
    await t.billingNotice("paymentOverdue", "episode_1");
    await t.billingNotice("paymentOverdue", "episode_1");
    await t.billingNotice("paymentOverdue", "episode_2");
    await t.work();
    expect(t.email.calls.map((c) => c.recipient)).toEqual(["owner@example.test", "owner@example.test"]);
  });

  it("isn't sent once the payment succeeded: in the history, not on the staff list", async () => {
    const t = notificationsHarness();
    await t.billingNotice("paymentOverdue", "bn_1", { deadline: new Date(t.clock.now().getTime() + DAY) });
    t.billing.untrue.add("bn_1");
    await t.work();
    t.clock.advance(2 * DAY);
    expect(t.states()).toEqual(["dropped:noLongerTrue"]);
    expect((await t.app.forBackOffice.failedEssentials({ actor: admin })).items).toEqual([]);
    const { items } = await t.app.forBackOffice.deliveryHistory({ actor: admin, accountId: ACCOUNT });
    expect(items[0]?.deliveries[0]?.reason).toBe("noLongerTrue");
  });

  it("a payment problem told too late is listed, though it was sent", async () => {
    const t = notificationsHarness();
    await t.billingNotice("paymentOverdue", "bn_1", { deadline: new Date(t.clock.now().getTime() + HOUR) });
    t.clock.advance(2 * HOUR);
    await t.work();
    expect(t.states()).toEqual(["sent"]);
    expect((await t.app.forBackOffice.failedEssentials({ actor: admin })).items[0]?.problems).toEqual(["deadlineMissed"]);
  });

  it("tells Billing each change of a fee change email's outcome, once", async () => {
    const t = notificationsHarness();
    const told = () => t.outbox.ofType<{ noticeId: string; outcome: string }>("FeeChangeNoticeOutcome").map((e) => `${e.payload.noticeId}:${e.payload.outcome}`);
    await t.billingNotice("feeChanging", "fee_1");
    await t.work();
    const { id } = t.deliveries()[0]!;
    await t.report({ reportId: "r1", deliveryId: id, kind: "accepted", occurredAt: t.clock.now() });
    await t.settle();
    expect(told()).toEqual(["fee_1:accepted"]);
    await t.report({ reportId: "r2", deliveryId: id, kind: "permanentBounce", occurredAt: t.clock.now(), address: "owner@example.test" });
    await t.report({ reportId: "r2", deliveryId: id, kind: "permanentBounce", occurredAt: t.clock.now(), address: "owner@example.test" });
    await t.settle();
    expect(told()).toEqual(["fee_1:accepted", "fee_1:notDelivered"]);
    // The address is blocked now, so the next one is never sent; nor one with nobody to tell.
    await t.billingNotice("feeChanging", "fee_2");
    await t.work();
    t.account.families[0]!.owner = null as never;
    await t.billingNotice("feeChanging", "fee_3");
    await t.work();
    expect(told().slice(2)).toEqual(["fee_2:notDelivered", "fee_3:notDelivered"]);
  });

  it("follows the ownership while it waits", async () => {
    const t = notificationsHarness();
    await t.billingNotice("feeChanging", "fee_1");
    await t.plan();
    t.account.families[0]!.owner = PARTNER;
    await t.work();
    await t.work();
    expect(t.email.calls.map((c) => c.recipient)).toEqual(["partner@example.test"]);
    expect(t.states()).toEqual(["dropped:recipientGone", "sent"]);
    expect(t.outbox.ofType<{ outcome: string }>("FeeChangeNoticeOutcome").map((e) => e.payload.outcome)).toEqual(["accepted"]);
  });

  it("goes to an owner who hands the account over and gets it back before anything is sent, however often", async () => {
    const t = notificationsHarness();
    const family = t.account.families[0]!;
    const told = () => t.outbox.ofType<{ outcome: string }>("FeeChangeNoticeOutcome").map((e) => e.payload.outcome);
    await t.billingNotice("feeChanging", "fee_1");
    await t.plan();
    for (const owner of [PARTNER, OWNER, PARTNER, OWNER]) {
      family.owner = owner;
      await t.app.forWorker.sendDueDeliveries({ actor: system, lane: "standard" });
      expect(t.states().filter((s) => s === "pending")).toHaveLength(1);
      expect(told()).toEqual([]);
    }
    await t.work();
    expect(t.email.calls.map((c) => c.recipient)).toEqual(["owner@example.test"]);
    expect(t.states()).toEqual(["sent", "dropped:recipientGone"]);
    expect(told()).toEqual(["accepted"]);
  });

  it("without any owner: listed for staff, and Billing hears that nobody was told", async () => {
    const t = notificationsHarness();
    await t.billingNotice("feeChanging", "fee_1");
    await t.plan();
    t.account.families[0]!.owner = null as never;
    await t.work();
    expect(t.email.calls).toEqual([]);
    expect(t.states()).toEqual(["failed"]);
    expect((await t.app.forBackOffice.failedEssentials({ actor: admin })).items[0]?.deliveries[0]?.reason).toBe("noOwner");
    expect(t.outbox.ofType<{ outcome: string }>("FeeChangeNoticeOutcome").map((e) => e.payload.outcome)).toEqual(["notDelivered"]);
  });

  it("a resend by staff needs a reason, and a warning understood when it may arrive twice", async () => {
    const t = notificationsHarness();
    t.email.answer({ kind: "unknown" });
    await t.billingNotice();
    await t.work();
    t.clock.advance(16 * MINUTE);
    await t.settle();
    const { id } = t.deliveries()[0]!;
    const again = (over: object = {}) => t.app.forBackOffice.sendAgain({ actor: admin, deliveryId: id, reason: "parent never got it", ...over });
    await expect(again({ reason: " " })).rejects.toThrow("error.notification.reason_required");
    await expect(again({ reason: "for owner@example.test" })).rejects.toThrow("error.notification.reason_no_address");
    await expect(again({ actor: { ...admin, permissions: ["content_curator"] } })).rejects.toThrow("error.not_authorised");
    await expect(again({ actor: parent() })).rejects.toThrow("error.not_authorised");
    expect(await again()).toEqual({ queued: false, reason: "error.notification.confirm_may_repeat" });
    expect(await again({ confirmedMayRepeat: true })).toEqual({ queued: true });
    await t.work();
    expect(t.states()).toEqual(["sent"]);
    const { items } = await t.app.forBackOffice.deliveryHistory({ actor: admin, accountId: ACCOUNT });
    expect(items[0]?.staffActions.map((a) => a.outcome)).toEqual(["error.notification.confirm_may_repeat", "queued"]);
  });
});

describe("the two deletion emails (N26)", () => {
  const first = { deletionId: "del_1", finalDeliveryId: "ed_9" };
  const sent = (t: ReturnType<typeof notificationsHarness>) => t.email.calls.map((c) => c.alertType);

  it("go in order, whatever order their events come in, and only the last releases the address", async () => {
    const t = notificationsHarness();
    t.hold("ed_9", "accountDeleted");
    await t.happened("AccountDeletionCompleted", first);
    await t.work();
    expect(sent(t)).toEqual([]);
    await t.happened("IdentityErasureCompleted", first);
    await t.work();
    expect(sent(t)).toEqual(["accountDeletionStarted"]);
    expect(t.identity.finished).toEqual([]);
    t.clock.advance(2 * MINUTE);
    await t.work();
    expect(sent(t)).toEqual(["accountDeletionStarted", "accountDeleted"]);
    expect(t.identity.finished).toEqual([{ deliveryId: "ed_9", result: "sent" }]);
  });

  it("the last goes alone after a day, and the first never after it", async () => {
    const t = notificationsHarness();
    t.hold("ed_9", "accountDeleted");
    await t.happened("AccountDeletionCompleted", first);
    await t.work();
    t.clock.advance(DAY + MINUTE);
    t.identity.unreachable = true; // so the address is still held afterwards
    await t.work();
    t.identity.unreachable = false;
    t.clock.advance(10 * MINUTE);
    await t.work();
    expect(sent(t)).toEqual(["accountDeleted"]);
    t.hold("ed_9", "accountDeleted");
    await t.happened("IdentityErasureCompleted", first);
    await t.work();
    expect(sent(t)).toEqual(["accountDeleted"]);
  });

  it("a deletion without an address to write to creates nothing; one with an expired address is on record", async () => {
    const t = notificationsHarness();
    await t.happened("AccountDeletionCompleted", { deletionId: "del_1", finalDeliveryId: null });
    expect(t.allNotices()).toEqual([]);
    await t.happened("AccountDeletionCompleted", first);
    t.clock.advance(31 * DAY);
    await t.plan();
    expect(t.allNotices()[0]).toMatchObject({ state: "dropped", dropReason: "stale" });
  });
});
