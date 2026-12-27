import { describe, expect, it } from "vitest";
import type { UserId } from "../../../shared/kernel/actor.js";
import { about, ACCOUNT, admin, BRAND, CHILD, childOn, DAY, HOUR, MINUTE, notificationsHarness, OWNER, parent, PARTNER, system } from "../harness.js";

const completed = { at: new Date("2027-01-10T08:00:00Z"), scorePercent: 78, weakTopics: ["Breuke"], nextStep: "Volgende stap" };

describe("an alert to the parents", () => {
  it("goes to each parent by email and to each phone, less what they muted", async () => {
    const t = notificationsHarness();
    t.prep.sessions.set("s1", t.session({ completed }));
    await t.phone(parent());
    await t.phone(parent(), "tablet-owner");
    await t.app.forParentScreens.setMute({ actor: parent(PARTNER), alertType: "sessionCompleted", channel: "email", muted: true });
    await t.happened("SessionCompleted", { ...about, sessionId: "s1" });
    await t.work();
    expect(t.email.calls.map((c) => c.recipient)).toEqual(["owner@example.test"]);
    expect(t.push.calls).toHaveLength(2);
    expect(t.leftOut().sort()).toEqual([`${PARTNER}:email:muted`, `${PARTNER}:push:noPhone`]);
    // Weak topics and the next step stay out of the push (O-N1).
    expect(JSON.stringify(t.push.calls)).not.toMatch(/Breuke|Volgende/);
    expect(t.push.calls[0]).toMatchObject({ opens: { screen: "prepSession", reference: "s1" } });
    expect(t.email.calls[0]?.text).toContain("Breuke");
    const { items } = await t.app.forBackOffice.deliveryHistory({ actor: admin, accountId: ACCOUNT });
    expect(JSON.stringify(items)).not.toMatch(/example\.test|Anja|Breuke|https:/);
  });

  it("a mute made while it waits still counts; one parent's mute never touches the other", async () => {
    const t = notificationsHarness();
    t.prep.tests.set("a1", t.test);
    await t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "child" });
    await t.plan();
    await t.app.forParentScreens.setMute({ actor: parent(), alertType: "testAdded", channel: "email", muted: true });
    await t.work();
    expect(t.email.calls.map((c) => c.recipient)).toEqual(["partner@example.test"]);
  });

  it("isn't created by a parent's own change", async () => {
    const t = notificationsHarness();
    await t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "parent" });
    await t.happened("StrategySwitched", { ...about, assessmentId: "a1", by: "parent" });
    expect(t.allNotices()).toEqual([]);
  });

  it("goes nowhere without access, or to a parent who left; there is no email to an unproven address", async () => {
    const t = notificationsHarness();
    t.prep.tests.set("a1", t.test);
    const added = () => t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "child" });
    await added();
    await t.plan();
    t.account.families[0]!.parents = [OWNER];
    t.identity.addresses.set(OWNER, { address: "owner@example.test", proven: false });
    await t.work();
    expect(t.states()).toEqual(["dropped:noAddress", "dropped:recipientGone"]);
    t.billing.suspended.add(`${ACCOUNT}|${BRAND}`);
    await added();
    await t.work();
    expect(t.leftOut()).toContain("null:null:noAccess");
    expect(t.email.calls).toEqual([]);
  });

  it("a complaint about spam stops ordinary email but not essential email", async () => {
    const t = notificationsHarness();
    t.prep.tests.set("a1", t.test);
    await t.billingNotice();
    await t.work();
    await t.report({ reportId: "r1", deliveryId: t.deliveries()[0]!.id, kind: "complaint", occurredAt: t.clock.now(), address: "owner@example.test" });
    await t.settle();
    expect((await t.app.forParentScreens.getPreferences(parent())).emailBlocked).toBe(true);
    await t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "child" });
    await t.billingNotice("paymentOverdue", "bn_2");
    await t.work();
    expect(t.email.calls.map((c) => `${c.alertType}:${c.recipient}`).sort()).toEqual(["paymentOverdue:owner@example.test", "paymentOverdue:owner@example.test", "testAdded:partner@example.test"]);
    // A changed address starts clean.
    t.identity.addresses.set(OWNER, { address: "owner2@example.test", proven: true });
    expect((await t.app.forParentScreens.getPreferences(parent())).emailBlocked).toBe(false);
  });

  it("only for a missed prep session that wasn't done after all", async () => {
    const t = notificationsHarness();
    t.prep.sessions.set("s1", t.session());
    await t.happened("SessionMissed", { ...about, sessionId: "s1" });
    await t.plan();
    t.prep.sessions.set("s1", t.session({ completed }));
    await t.work();
    expect(t.states()).toEqual(["dropped:noLongerTrue", "dropped:noLongerTrue"]);
  });

  it("switched off by an operator: dropped with that reason", async () => {
    const t = notificationsHarness();
    t.switches.off.add("testAdded");
    t.prep.tests.set("a1", t.test);
    await t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "child" });
    await t.work();
    expect(t.states()).toEqual(["dropped:switchedOff", "dropped:switchedOff"]);
  });
});

describe("a prep session reminder (N31)", () => {
  const scheduled = (t: ReturnType<typeof notificationsHarness>, revision: number, minutes: number) =>
    t.happened("SessionScheduled", { ...about, sessionId: "s1", revision, scheduledAt: new Date(t.clock.now().getTime() + minutes * MINUTE) });

  it("comes at the scheduled time, by push only, to the parent and the child", async () => {
    const t = notificationsHarness();
    t.prep.sessions.set("s1", t.session());
    await t.phone(parent());
    await t.phone(childOn("ld_1"));
    await scheduled(t, 1, 60);
    await t.work();
    expect(t.push.calls).toEqual([]);
    t.clock.advance(HOUR);
    await t.work();
    expect(t.push.calls.map((c) => c.alertType).sort()).toEqual(["sessionDue", "sessionDueChild"]);
    expect(t.push.calls.find((c) => c.alertType === "sessionDueChild")?.body).toBe('{"subject":"Wiskunde"}');
    expect(t.email.calls).toEqual([]);
  });

  it("moved from 16:00 to 17:00 and back: one reminder, at 16:00", async () => {
    const t = notificationsHarness();
    await t.phone(parent());
    await scheduled(t, 1, 60);
    await scheduled(t, 2, 120);
    await scheduled(t, 3, 60);
    t.prep.sessions.set("s1", t.session({ dueRevision: 3 }));
    t.clock.advance(HOUR);
    await t.work();
    t.clock.advance(HOUR);
    await t.work();
    expect(t.push.calls).toHaveLength(1);
  });

  it("done already, or found more than half an hour late: nothing", async () => {
    const t = notificationsHarness();
    await t.phone(parent());
    t.prep.sessions.set("s1", t.session({ dueRevision: null }));
    await scheduled(t, 1, 0);
    await t.work();
    expect(t.states()).toEqual(["dropped:noLongerTrue"]);
    await scheduled(t, 2, 0);
    t.clock.advance(31 * MINUTE);
    await t.work();
    expect(t.push.calls).toEqual([]);
  });
});

describe("phones (N13, N33)", () => {
  const sibling = "user_sibling" as UserId;

  it("siblings on one phone: a renewed token counts for both, a late refusal of the old one for neither", async () => {
    const t = notificationsHarness();
    t.account.families[0]!.children.push(sibling);
    t.account.names.set(sibling, "Ben");
    t.prep.sessions.set("s1", t.session());
    t.prep.sessions.set("s2", t.session());
    await t.phone(childOn("ld_1"), "shared-phone", "old");
    await t.phone(childOn("ld_2", sibling), "shared-phone", "old");
    const due = async (childId: string, sessionId: string) => t.happened("SessionScheduled", { ...about, childId, sessionId, revision: 1, scheduledAt: t.clock.now() });
    await due(CHILD, "s1");
    t.push.answer(async () => {
      await t.phone(childOn("ld_1"), "shared-phone", "new", true, "old");
      return { kind: "addressGone" };
    });
    await t.work();
    await due(CHILD, "s1");
    await due(sibling, "s2");
    await t.work();
    expect(t.push.calls.map((c) => c.token)).toEqual(["old", "new", "new"]);
    await t.app.forWorker.removePushForDevice({ actor: system, linkedDeviceId: "ld_1" });
    await due(CHILD, "s1");
    await due(sibling, "s2");
    await t.work();
    expect(t.push.calls).toHaveLength(4);
  });

  it("a renewal reaches nobody in another brand, and nobody on a phone the caller can't show to be theirs", async () => {
    const t = notificationsHarness();
    const token = async (who: UserId, brandId = BRAND) => (await t.deps.uow.run(({ repos }) => repos.notifications.registrations.ofUsers([who], brandId))).map((p) => `${p.token}:${p.allowed}`);
    await t.phone(childOn("ld_1"), "same-id", "slaag-1");
    await t.phone(childOn("ld_2", sibling), "same-id", "slaag-1");
    await t.phone({ ...childOn("ld_3"), brandId: "ander" }, "same-id", "ander-1");
    // Somebody who only knows the installation ID gets a registration of their own, and touches nobody's.
    await t.phone(parent(PARTNER), "same-id", "stranger", false, "a guess");
    expect([await token(CHILD), await token(sibling), await token(CHILD, "ander")]).toEqual([["slaag-1:true"], ["slaag-1:true"], ["ander-1:true"]]);
    await t.phone(childOn("ld_1"), "same-id", "slaag-2", false, "slaag-1");
    expect([await token(CHILD), await token(sibling), await token(CHILD, "ander"), await token(PARTNER)]).toEqual([["slaag-2:false"], ["slaag-2:false"], ["ander-1:true"], ["stranger:false"]]);
  });

  it("a gone token is forgotten, an ended sign-in hears nothing more, and blocked notifications count as no phone", async () => {
    const t = notificationsHarness();
    t.prep.tests.set("a1", t.test);
    const added = () => t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "child" });
    await t.phone(parent());
    await t.phone(parent(PARTNER));
    t.identity.endedHolders.add(`sign-in-${PARTNER}`);
    t.push.answer({ kind: "addressGone" });
    await added();
    await t.work();
    await t.phone(parent(PARTNER, { signInId: "s-new" }), "other-phone", "token-x", false);
    await added();
    await t.work();
    expect(t.push.calls).toHaveLength(1);
    expect((await t.app.forParentScreens.getPreferences(parent())).hasPhone).toBe(false);
  });

  it("child mode on a parent's phone needs none of its own; a browser and a stranger get none", async () => {
    const t = notificationsHarness();
    expect(await t.phone({ ...childOn("x"), via: { method: "handOver", handOverRef: "h" } })).toEqual({ registered: false });
    await expect(t.phone(parent(OWNER, { app: "web" }))).rejects.toThrow("error.not_authorised");
    await t.phone(parent());
    await t.app.forDevices.unregisterPush({ actor: parent(), installationId: `phone-${OWNER}` });
    expect((await t.app.forParentScreens.getPreferences(parent())).hasPhone).toBe(false);
  });

  it("an unknown outcome is tried again at once, three times at most", async () => {
    const t = notificationsHarness();
    t.prep.sessions.set("s1", t.session());
    await t.phone(parent());
    t.push.usually = () => ({ kind: "unknown" });
    await t.happened("SessionScheduled", { ...about, sessionId: "s1", revision: 1, scheduledAt: t.clock.now() });
    for (let i = 0; i < 8; i++) {
      await t.work();
      await t.settle();
      t.clock.advance(2 * MINUTE);
    }
    expect(t.push.calls).toHaveLength(3);
    expect(t.states()).toEqual(["failed"]);
  });
});

describe("the weekly digest (N28, N32)", () => {
  const week = { sessionsCompleted: 3, sessionsMissed: 1, readinessPercent: 70, upcoming: [] };
  const start = (t: ReturnType<typeof notificationsHarness>) => t.app.forWorker.startWeeklyDigest({ actor: system });

  it("is one email per parent and brand, with that brand's figures and access only", async () => {
    const t = notificationsHarness();
    t.clock.set(new Date("2027-01-10T16:05:00Z"));
    t.account.families.push({ accountId: ACCOUNT, brandId: "ander", owner: OWNER, parents: [OWNER], children: [CHILD], language: "en" });
    t.account.families.push({ accountId: "acc_2", brandId: BRAND, owner: "x", parents: ["x"], children: [], language: "af" });
    t.billing.suspended.add(`acc_2|${BRAND}`);
    t.prep.digests.set(`${ACCOUNT}|${BRAND}`, [{ childId: CHILD, ...week }]);
    t.prep.digests.set(`${ACCOUNT}|ander`, [{ childId: CHILD, ...week, sessionsCompleted: 9 }]);
    expect(await start(t)).toEqual({ week: "2027-W01", accounts: 2 });
    await start(t);
    await t.work();
    expect(t.email.calls.map((c) => `${c.brandId}:${c.recipient}`).sort()).toEqual(["ander:owner@example.test", "slaag:owner@example.test", "slaag:partner@example.test"]);
    expect(t.email.calls.find((c) => c.brandId === "ander")?.text).toMatch(/"language":"en".*"sessionsCompleted":9/);
    expect(t.prep.digestWeeks[0]).toEqual({ from: new Date("2027-01-03T16:00:00Z"), to: new Date("2027-01-10T16:00:00Z") });
  });

  it("isn't started after Monday 12:00", async () => {
    const t = notificationsHarness();
    t.clock.set(new Date("2027-01-11T10:00:00Z"));
    expect(await start(t)).toBeNull();
  });

  it("can be stopped from the email: only that parent, that brand, that email; twice is harmless", async () => {
    const t = notificationsHarness();
    t.clock.set(new Date("2027-01-10T16:05:00Z"));
    t.prep.digests.set(`${ACCOUNT}|${BRAND}`, [{ childId: CHILD, ...week }]);
    await start(t);
    await t.work();
    const address = new URL(t.email.calls.find((c) => c.recipient.startsWith("owner"))!.unsubscribeAddress!);
    const token = address.searchParams.get("token")!;
    expect(await t.app.forEmailLinks.muteFromEmail(`${token}x`)).toBe("invalid");
    expect(await t.app.forEmailLinks.muteFromEmail("")).toBe("invalid");
    expect(await t.app.forEmailLinks.muteFromEmail(token)).toBe("muted");
    expect(await t.app.forEmailLinks.muteFromEmail(token)).toBe("muted");
    const muted = (await t.app.forParentScreens.getPreferences(parent())).alerts.flatMap((a) => a.channels.filter((c) => c.muted).map((c) => `${a.alertType}:${c.channel}`));
    expect(muted).toEqual(["weeklyDigest:email"]);
    t.clock.advance(7 * DAY);
    await start(t);
    await t.work();
    expect(t.email.calls.slice(2).map((c) => c.recipient)).toEqual(["partner@example.test"]);
  });
});

describe("an old digest link after its User has gone (N27, N32)", () => {
  const claim = { userId: OWNER, brandId: BRAND, alertType: "weeklyDigest" as const };
  const mutes = (t: ReturnType<typeof notificationsHarness>) => t.deps.uow.run(({ repos }) => repos.notifications.mutes.ofUsers([OWNER], BRAND));
  const paths = {
    "erased everywhere": (t: ReturnType<typeof notificationsHarness>) => t.app.forWorker.eraseUserNotifications({ actor: system, userId: OWNER }),
    "left the brand": (t: ReturnType<typeof notificationsHarness>) => t.app.forWorker.eraseNotificationData({ actor: system, accountId: ACCOUNT, brandId: BRAND, membersLeavingBrand: [OWNER] }),
  };

  it.each(Object.entries(paths))("%s: the same answer, and nothing is stored", async (name, remove) => {
    const t = notificationsHarness();
    const token = t.deps.unsubscribeTokens.sign(claim);
    expect(await t.app.forEmailLinks.muteFromEmail(token)).toBe("muted");
    expect(await mutes(t)).toHaveLength(1);
    // Each context alone is enough to know.
    if (name === "erased everywhere") t.identity.addresses.delete(OWNER);
    else t.account.families[0]!.parents = [PARTNER];
    await remove(t);
    t.clock.advance(400 * DAY);
    await t.app.forWorker.purgeOldRecords({ actor: system });
    expect(await t.app.forEmailLinks.muteFromEmail(token)).toBe("muted");
    expect(await mutes(t)).toEqual([]);
  });

  it.each(Object.entries(paths))("%s while the request is under way: nothing is stored", async (_, remove) => {
    const t = notificationsHarness();
    // Account still answers as it was: the removal lands between the answer and the write.
    t.account.onRead = () => remove(t);
    expect(await t.app.forEmailLinks.muteFromEmail(t.deps.unsubscribeTokens.sign(claim))).toBe("muted");
    expect(await mutes(t)).toEqual([]);
  });

  it("works again for somebody who came back to the brand", async () => {
    const t = notificationsHarness();
    await paths["left the brand"](t);
    expect(await t.app.forEmailLinks.muteFromEmail(t.deps.unsubscribeTokens.sign(claim))).toBe("muted");
    expect(await mutes(t)).toHaveLength(1);
  });

  it("isn't answered on a guess while Account is out of reach", async () => {
    const t = notificationsHarness();
    t.account.unreachable = true;
    await expect(t.app.forEmailLinks.muteFromEmail(t.deps.unsubscribeTokens.sign(claim))).rejects.toThrow();
  });
});

describe("staff alerts and settings", () => {
  it("go to everyone with the permission, in no brand; somebody who lost it gets none", async () => {
    const t = notificationsHarness();
    t.identity.staff.set("cur_1", new Set(["content_curator"]));
    t.identity.staff.set("cur_2", new Set(["content_curator"]));
    for (const id of ["cur_1", "cur_2"]) t.identity.addresses.set(id, { address: `${id}@example.test`, proven: true });
    await t.happened("SourcePipelinePaused", { sourceDocumentId: "src_1" });
    await t.happened("UsageLimitReached", { subjectType: "user", subjectId: "u", limitKey: "k", alertsStaff: false });
    await t.plan();
    t.identity.staff.delete("cur_2");
    await t.work();
    expect(t.email.calls).toHaveLength(1);
    expect(t.email.calls[0]).toMatchObject({ recipient: "cur_1@example.test", brandId: null });
  });

  it("only parents have preferences, and only for what may be muted", async () => {
    const t = notificationsHarness();
    await expect(t.app.forParentScreens.getPreferences(childOn("ld_1"))).rejects.toThrow("error.auth.parent_only");
    await expect(t.app.forParentScreens.setMute({ actor: parent(), alertType: "paymentOverdue", channel: "email", muted: true })).rejects.toThrow();
    await expect(t.app.forParentScreens.setMute({ actor: parent(), alertType: "sessionDue", channel: "email", muted: true })).rejects.toThrow();
  });

  it("switched off until every context an alert needs exists", async () => {
    const t = notificationsHarness({ available: new Set(["identity"]) });
    await t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "child" });
    await t.billingNotice();
    expect(t.allNotices()).toEqual([]);
    expect(t.app.forWorker.isAvailable("questionHeld")).toBe(true);
    expect(t.app.forWorker.isAvailable("weeklyDigest")).toBe(false);
  });
});

describe("a deleted account (N27)", () => {
  it("leaves nothing behind, and a late event creates nothing", async () => {
    const t = notificationsHarness();
    t.prep.tests.set("a1", t.test);
    const added = () => t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "child" });
    const erase = () => t.app.forWorker.eraseNotificationData({ actor: system, accountId: ACCOUNT, brandId: BRAND, membersLeavingBrand: [PARTNER] });
    await t.phone(parent());
    await t.phone(parent(PARTNER));
    await t.app.forParentScreens.setMute({ actor: parent(), alertType: "testAdded", channel: "email", muted: true });
    await added();
    await t.work();
    await erase();
    await erase();
    await added();
    await t.billingNotice();
    await t.work();
    expect(t.allNotices()).toEqual([]);
    expect(t.deliveries()).toEqual([]);
    // The owner has another account in this brand: their settings stay.
    const kept = await t.app.forParentScreens.getPreferences(parent());
    expect([kept.hasPhone, kept.alerts.find((a) => a.alertType === "testAdded")?.channels.find((c) => c.channel === "email")?.muted]).toEqual([true, true]);
    expect((await t.app.forParentScreens.getPreferences(parent(PARTNER))).hasPhone).toBe(false);
  });
});

describe("keeping records", () => {
  it("purges after 90 days, billing emails after a year, never a reminder still to come; repeats a missed clean-up", async () => {
    const t = notificationsHarness();
    t.prep.tests.set("a1", t.test);
    await t.happened("AssessmentAdded", { ...about, assessmentId: "a1", actor: "child" });
    await t.happened("SessionScheduled", { ...about, sessionId: "s1", revision: 1, scheduledAt: new Date(t.clock.now().getTime() + 120 * DAY) });
    await t.billingNotice();
    t.hold("ed_1");
    await t.happened("EmailVerificationRequested", { deliveryId: "ed_1", brandId: BRAND, language: "af" });
    const finish = t.identity.finishDelivery.bind(t.identity);
    t.identity.finishDelivery = async () => {
      throw new Error("down");
    };
    await t.work();
    t.identity.finishDelivery = finish;
    expect(t.identity.finished).toEqual([]);
    t.clock.advance(91 * DAY);
    const purge = () => t.app.forWorker.purgeOldRecords({ actor: system });
    expect((await purge()).addressesFinished).toBe(1);
    expect(t.identity.finished).toHaveLength(1);
    expect(t.allNotices().map((n) => n.alertType).sort()).toEqual(["paymentOverdue", "sessionDue", "sessionDueChild"]);
    t.clock.advance(300 * DAY);
    await t.work();
    await purge();
    expect(t.allNotices()).toEqual([]);
  });
});
