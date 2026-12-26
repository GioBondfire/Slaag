import { describe, expect, it } from "vitest";
import type { UserId } from "../../../shared/kernel/actor.js";
import { TestDevice } from "../device.js";
import { BRAND, identityHarness, type IdentityHarness, system, WEB } from "../harness.js";

const MINUTE = 60_000;

async function linked(h: IdentityHarness, name = "parent") {
  const f = await h.family({ name });
  const { code } = await h.identity.forLearnerApp.issueLinkCode({ actor: f.parent, childId: f.child });
  const device = new TestDevice();
  const result = await h.identity.forLearnerApp.redeemLinkCode(device.redemption(code));
  if (result.outcome !== "linked") throw new Error(result.outcome);
  return { ...f, code, device, linkId: result.linkId, accessToken: result.accessToken };
}

async function signIn(h: IdentityHarness, device: TestDevice, linkId: string, brandId = BRAND) {
  const app = h.identity.forLearnerApp;
  const c = await app.issueSignInChallenge({ linkId, ipAddress: "203.0.113.7" });
  if (c.outcome !== "issued") throw new Error(c.outcome);
  return app.signInWithLinkedDevice({ linkId, brandId, challenge: c.challenge, payloadVersion: c.payloadVersion, signature: device.sign(c.challenge, linkId, brandId) });
}

describe("linking a child's device (AC-A9, A10, A12)", () => {
  it("code → linked → signs in in the background → parent sees it → unlinked", async () => {
    const h = await identityHarness();
    const { identity } = h;
    const l = await linked(h);
    const first = await identity.forResolver.authenticate({ headers: new Headers(), childAccessToken: l.accessToken }, WEB);
    expect(first.principal).toMatchObject({ kind: "child", userId: l.child, via: { method: "linkedDevice", deviceId: l.linkId }, syncOnly: false });

    h.clock.advance(29 * MINUTE);
    expect((await signIn(h, l.device, l.linkId)).outcome).toBe("signedIn");
    const [listed] = await identity.forParentScreens.getLinkedDevices({ actor: l.parent });
    expect(listed).toMatchObject({ linkId: l.linkId, childId: l.child, label: "Test device", linkedBy: l.parent.userId, lastSeenAt: h.clock.now() });

    const via = { method: "linkedDevice" as const, deviceId: l.linkId };
    const child = h.childActor(l.child, l.accountId, via);
    expect(await identity.forPrep.isSignInMethodLive(child)).toBe(true);
    await identity.forLearnerApp.unlinkDevice({ actor: l.parent, linkId: l.linkId });
    expect(await identity.forPrep.isSignInMethodLive(child)).toBe(false);
    expect((await signIn(h, l.device, l.linkId)).outcome).toBe("notLinked");
    expect(await identity.forParentScreens.getLinkedDevices({ actor: l.parent })).toEqual([]);
    await identity.forLearnerApp.unlinkDevice({ actor: l.parent, linkId: l.linkId }); // twice is fine
    expect(h.events("DeviceRevoked")).toEqual([{ deviceId: l.linkId, childId: l.child, brandId: BRAND, reason: "removedByParent" }]);
  });

  it("every code that isn't good gets the same answer", async () => {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const f = await h.family();
    const issue = () => app.issueLinkCode({ actor: f.parent, childId: f.child });
    const first = await issue();
    const second = await issue(); // supersedes the first
    const expired = await issue();
    h.clock.advance(15 * MINUTE);
    const wrongBrand = await issue();
    const answers = await Promise.all([
      app.redeemLinkCode(new TestDevice().redemption(first.code)),
      app.redeemLinkCode(new TestDevice().redemption(second.code)),
      app.redeemLinkCode(new TestDevice().redemption(expired.code)),
      app.redeemLinkCode(new TestDevice().redemption(wrongBrand.code, "brand_2")),
      app.redeemLinkCode(new TestDevice().redemption("ABCD-EFGH")),
      app.redeemLinkCode(new TestDevice().redemption("hello")),
    ]);
    expect(answers).toEqual(Array(6).fill({ outcome: "codeNotValid" }));
    expect((await app.redeemLinkCode(new TestDevice().redemption(wrongBrand.code.toLowerCase()))).outcome).toBe("linked");
  });

  it("a lost answer: the same device gets 'already linked', nobody else does (I58)", async () => {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const l = await linked(h);
    const again = () => app.redeemLinkCode(l.device.redemption(l.code));
    expect(await again()).toEqual({ outcome: "alreadyLinked", linkId: l.linkId, childId: l.child });
    expect((await signIn(h, l.device, l.linkId)).outcome).toBe("signedIn");
    // Same installation, another key; and another installation with the key.
    expect((await app.redeemLinkCode({ ...l.device.redemption(l.code), deviceKey: new TestDevice().deviceKey })).outcome).toBe("codeNotValid");
    expect((await app.redeemLinkCode({ ...l.device.redemption(l.code), installationId: crypto.randomUUID() })).outcome).toBe("codeNotValid");
    await app.unlinkDevice({ actor: l.parent, linkId: l.linkId });
    expect((await again()).outcome).toBe("codeNotValid");
    expect(h.events("DeviceLinked")).toHaveLength(1);
  });

  it("a retry stops with the code's own fifteen minutes", async () => {
    const h = await identityHarness();
    const l = await linked(h);
    h.clock.advance(15 * MINUTE);
    expect((await h.identity.forLearnerApp.redeemLinkCode(l.device.redemption(l.code))).outcome).toBe("codeNotValid");
  });

  it("ten wrong codes block the address, right codes don't count, and unreachable counters refuse (I66)", async () => {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const f = await h.family();
    const good = () => app.issueLinkCode({ actor: f.parent, childId: f.child });
    for (let i = 0; i < 9; i++) await app.redeemLinkCode(new TestDevice().redemption("ABCD-EFGH"));
    expect((await app.redeemLinkCode(new TestDevice().redemption((await good()).code))).outcome).toBe("linked"); // the tenth
    expect((await app.redeemLinkCode(new TestDevice().redemption("ABCD-EFGH"))).outcome).toBe("codeNotValid");
    expect((await app.redeemLinkCode(new TestDevice().redemption((await good()).code))).outcome).toBe("tryAgain");
    const elsewhere = new TestDevice().redemption((await good()).code, BRAND, "198.51.100.1");
    h.usageLimits.unreachable = true;
    expect((await app.redeemLinkCode(elsewhere)).outcome).toBe("tryAgain");
    h.usageLimits.unreachable = false;
    expect((await app.redeemLinkCode(elsewhere)).outcome).toBe("linked");
  });

  it("a challenge works once, for its own link, brand and two minutes (I65)", async () => {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const a = await linked(h);
    const b = await linked(h, "other");
    const challenge = async (linkId: string) => {
      const c = await app.issueSignInChallenge({ linkId, ipAddress: "203.0.113.7" });
      if (c.outcome !== "issued") throw new Error();
      return c.challenge;
    };
    const attempt = (challenge: string, device: TestDevice, linkId: string, brandId = BRAND) =>
      app.signInWithLinkedDevice({ linkId, brandId, challenge, payloadVersion: 1, signature: device.sign(challenge, linkId, brandId) });
    const one = await challenge(a.linkId);
    const both = await Promise.all([attempt(one, a.device, a.linkId), attempt(one, a.device, a.linkId)]);
    expect(both.map((r) => r.outcome).sort()).toEqual(["signedIn", "tryAgain"]);
    expect((await attempt(await challenge(a.linkId), b.device, b.linkId)).outcome).toBe("tryAgain");
    expect((await attempt(await challenge(a.linkId), a.device, a.linkId, "brand_2")).outcome).toBe("notLinked");
    expect((await attempt(await challenge(a.linkId), b.device, a.linkId)).outcome).toBe("tryAgain"); // another device's key
    const late = await challenge(a.linkId);
    h.clock.advance(2 * MINUTE);
    expect((await attempt(late, a.device, a.linkId)).outcome).toBe("tryAgain");
    expect((await attempt(await challenge("link_unknown"), a.device, "link_unknown")).outcome).toBe("notLinked");
  });

  it("two siblings on one browser: unlinking one leaves the other (I18)", async () => {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const f = await h.family({ children: 2 });
    const installation = crypto.randomUUID();
    const links: { device: TestDevice; linkId: string }[] = [];
    for (const childId of f.children) {
      const device = new TestDevice(installation);
      const r = await app.redeemLinkCode(device.redemption((await app.issueLinkCode({ actor: f.parent, childId })).code));
      if (r.outcome !== "linked") throw new Error();
      links.push({ device, linkId: r.linkId });
    }
    const [one, two] = links as [(typeof links)[0], (typeof links)[0]];
    await app.unlinkDevice({ actor: f.parent, linkId: one.linkId });
    expect((await signIn(h, one.device, one.linkId)).outcome).toBe("notLinked");
    expect((await signIn(h, two.device, two.linkId)).outcome).toBe("signedIn");
  });

  it("only a parent of this child, or support, may issue, list or unlink", async () => {
    const h = await identityHarness();
    const { identity } = h;
    const l = await linked(h);
    const stranger = await h.family({ name: "stranger" });
    const app = identity.forLearnerApp;
    const child = h.childActor(l.child, l.accountId, { method: "linkedDevice", deviceId: l.linkId });
    const curator = await h.staff(["content_curator"], { name: "curator" });
    const admin = await h.staff(["system_administrator"], { name: "admin" });
    await expect(app.issueLinkCode({ actor: stranger.parent, childId: l.child })).rejects.toThrow("error.auth.not_your_child");
    await expect(app.issueLinkCode({ actor: child, childId: l.child })).rejects.toThrow("error.auth.parent_only");
    await expect(app.unlinkDevice({ actor: stranger.parent, linkId: l.linkId })).rejects.toThrow("error.not_found");
    await expect(app.unlinkDevice({ actor: { ...l.parent, brandId: "brand_2" }, linkId: l.linkId })).rejects.toThrow("error.not_found");
    await expect(app.unlinkDevice({ actor: child, linkId: l.linkId })).rejects.toThrow("error.auth.parent_only");
    await expect(app.unlinkDevice({ actor: curator.actor, linkId: l.linkId })).rejects.toThrow("error.not_authorised");
    await expect(identity.forParentScreens.getLinkedDevices({ actor: child })).rejects.toThrow("error.auth.parent_only");
    expect(await identity.forParentScreens.getLinkedDevices({ actor: stranger.parent })).toEqual([]);
    await app.unlinkDevice({ actor: admin.actor, linkId: l.linkId });
    expect(h.events<{ reason: string }>("DeviceRevoked")[0]?.reason).toBe("removedBySupport");
  });

  it("a removed child loses codes and links and can't get new ones; twice changes nothing (I58)", async () => {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const l = await linked(h);
    const { code } = await app.issueLinkCode({ actor: l.parent, childId: l.child });
    const remove = () => h.identity.forWorker.unlinkRemovedChildDevices({ actor: system, childId: l.child });
    await remove();
    await remove();
    expect((await app.redeemLinkCode(new TestDevice().redemption(code))).outcome).toBe("codeNotValid");
    expect((await signIn(h, l.device, l.linkId)).outcome).toBe("notLinked");
    await expect(app.issueLinkCode({ actor: l.parent, childId: l.child })).rejects.toThrow("error.link_code.child_removed");
    expect(h.events("DeviceRevoked")).toHaveLength(1);
    await expect(h.identity.forWorker.unlinkRemovedChildDevices({ actor: l.parent, childId: l.child })).rejects.toThrow("error.not_authorised");
  });

  it("a removed parent's codes stop; the devices they linked don't (I46, I54)", async () => {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const l = await linked(h);
    const { code } = await app.issueLinkCode({ actor: l.parent, childId: l.child });
    await h.identity.forWorker.cancelRemovedParentCodes({ actor: system, parentId: l.parent.userId, accountId: "acc_other" });
    await h.identity.forWorker.cancelRemovedParentCodes({ actor: system, parentId: l.parent.userId, accountId: l.accountId });
    expect((await app.redeemLinkCode(new TestDevice().redemption(code))).outcome).toBe("codeNotValid");
    expect((await signIn(h, l.device, l.linkId)).outcome).toBe("signedIn");
  });

  it("a code issued while its parent is being removed is worth nothing, also after they join again (I54)", async () => {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const l = await linked(h);
    // The removal and its handler finish in the middle of issuing: after the check, before the code is saved.
    const { parentSince } = h.accounts;
    h.accounts.parentSince = async (userId, accountId) => {
      const since = await parentSince.call(h.accounts, userId, accountId);
      h.accounts.parentSince = parentSince;
      h.accounts.removeParent(l.parent.userId, l.accountId);
      await h.identity.forWorker.cancelRemovedParentCodes({ actor: system, parentId: l.parent.userId, accountId: l.accountId });
      return since;
    };
    const { code } = await app.issueLinkCode({ actor: l.parent, childId: l.child });
    const redeem = async () => (await app.redeemLinkCode(new TestDevice().redemption(code))).outcome;
    expect(await redeem()).toBe("codeNotValid");
    h.clock.advance(1000);
    h.accounts.addParent(l.parent.userId, l.accountId, h.clock.now());
    expect(await redeem()).toBe("codeNotValid");
    expect((await app.redeemLinkCode(l.device.redemption(l.code))).outcome).toBe("alreadyLinked");
    expect((await signIn(h, l.device, l.linkId)).outcome).toBe("signedIn");
  });

  it("a removed parent's late request replaces nobody's code", async () => {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const f = await h.family();
    const other = await h.family({ name: "other", children: 0 });
    h.accounts.addParent(other.parent.userId, f.accountId, new Date(h.clock.now().getTime() - 1000));
    const { code } = await app.issueLinkCode({ actor: { ...other.parent, accountId: f.accountId, children: f.children }, childId: f.child });
    h.accounts.removeParent(f.parent.userId, f.accountId);
    await expect(app.issueLinkCode({ actor: f.parent, childId: f.child })).rejects.toThrow("error.auth.not_your_child");
    expect((await app.redeemLinkCode(new TestDevice().redemption(code))).outcome).toBe("linked");
  });

  it("Account being down neither links nor counts against a right code (I66)", async () => {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const f = await h.family();
    const { code } = await app.issueLinkCode({ actor: f.parent, childId: f.child });
    const device = new TestDevice();
    h.accounts.unreachable = true;
    for (let i = 0; i < 12; i++) await expect(app.redeemLinkCode(device.redemption(code))).rejects.toThrow("unreachable");
    h.accounts.unreachable = false;
    expect((await app.redeemLinkCode(device.redemption(code))).outcome).toBe("linked");
  });

  it("no code, challenge or key reaches the outbox", async () => {
    const h = await identityHarness();
    const l = await linked(h);
    const all = JSON.stringify(h.uow.outbox.delivered);
    for (const secret of [l.code, l.code.replace("-", ""), l.device.deviceKey, l.accessToken]) expect(all).not.toContain(secret);
  });

  it("refuses an unknown child", async () => {
    const h = await identityHarness();
    const f = await h.family();
    const ghost = "user_ghost" as UserId;
    await expect(h.identity.forLearnerApp.issueLinkCode({ actor: { ...f.parent, children: [ghost] }, childId: ghost })).rejects.toThrow("error.not_found");
  });
});
