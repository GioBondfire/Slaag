import { describe, expect, it } from "vitest";
import type { UserId } from "../../../shared/kernel/actor.js";
import { TestDevice } from "../device.js";
import { BRAND, identityHarness, system, WEB } from "../harness.js";

describe("staff (6.3, I43, I61)", () => {
  it("bootstrap → set password → admitted → invites; the bootstrap then closes", async () => {
    const h = await identityHarness();
    const { bootstrapFirstAdministrator } = h.identity.forWorker;
    const boot = (email: string) => bootstrapFirstAdministrator({ actor: system, email, language: "af" });
    const first = await boot("Baas@Example.test");
    expect(first.setPasswordLink).toContain("/set-password#token=");
    await boot("baas@example.test"); // not active yet, so it may be repeated
    const profile = (await h.provider.findProfileByEmail("baas@example.test"))!;
    await expect(h.identity.providerHooks.backOfficeSignIn({ profileRef: profile.ref })).rejects.toThrow("error.auth.no_back_office_access"); // not proven
    await h.identity.providerHooks.passwordReset({ profileRef: profile.ref, scope: { app: "backOffice" }, at: h.clock.now() });
    await h.identity.providerHooks.backOfficeSignIn({ profileRef: profile.ref });
    await expect(boot("ander@example.test")).rejects.toThrow("error.staff.administrator_exists");
    expect(await h.provider.findProfileByEmail("ander@example.test")).toBeNull();

    const actor = { kind: "staff" as const, userId: first.userId, permissions: await h.identity.forBackOfficeResolver.getCurrentPermissions(first.userId) };
    const invited = await h.identity.forBackOffice.inviteBackOfficeUser({ actor, email: "kurator@example.test", permissions: ["content_curator"], language: "en" });
    expect(invited).toEqual({ userId: expect.any(String) }); // no link to whoever invites
    expect(h.events("StaffInvited")).toHaveLength(3);
  });

  it("someone who can already sign in gets no set-password link", async () => {
    const h = await identityHarness();
    const admin = await h.staff(["system_administrator"], { name: "admin" });
    await h.family({ name: "ouer" });
    await h.identity.forBackOffice.inviteBackOfficeUser({ actor: admin.actor, email: "ouer@example.test", permissions: ["moderator"], language: "af" });
    expect(h.events("StaffInvitedExisting")).toHaveLength(1);
    expect(h.provider.setPasswordLinks).toEqual([]);
  });

  it("the last active administrator stays, also next to a pending invitation and under two changes at once", async () => {
    const h = await identityHarness();
    const change = h.identity.forBackOffice.changeBackOfficePermissions;
    const a = await h.staff(["system_administrator"], { name: "a" });
    await h.staff(["system_administrator"], { name: "pending", active: false });
    await expect(change({ actor: a.actor, userId: a.userId, permissions: [] })).rejects.toThrow("error.staff.last_administrator");
    const b = await h.staff(["system_administrator"], { name: "b" });
    const both = await Promise.allSettled([change({ actor: a.actor, userId: b.userId, permissions: [] }), change({ actor: b.actor, userId: a.userId, permissions: ["moderator"] })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("taking permissions away works at once and clears the activation; only administrators may", async () => {
    const h = await identityHarness();
    const admin = await h.staff(["system_administrator"], { name: "admin" });
    const curator = await h.staff(["content_curator"], { name: "curator" });
    const { changeBackOfficePermissions, inviteBackOfficeUser, supportUserLookup } = h.identity.forBackOffice;
    await expect(changeBackOfficePermissions({ actor: curator.actor, userId: curator.userId, permissions: ["system_administrator"] })).rejects.toThrow("error.not_authorised");
    await expect(inviteBackOfficeUser({ actor: curator.actor, email: "x@example.test", permissions: ["moderator"], language: "af" })).rejects.toThrow("error.not_authorised");
    await expect(supportUserLookup({ actor: curator.actor, email: "x@example.test" })).rejects.toThrow("error.not_authorised");
    await changeBackOfficePermissions({ actor: admin.actor, userId: curator.userId, permissions: [] });
    expect(await h.identity.forBackOfficeResolver.getCurrentPermissions(curator.userId)).toEqual([]);
    expect((await h.repos().users.find(curator.userId))?.backOfficeActivatedAt).toBeNull();
    await expect(h.identity.providerHooks.backOfficeSignIn({ profileRef: curator.profileRef })).rejects.toThrow("error.auth.no_back_office_access");
  });

  it("support sees no provider IDs and no secrets", async () => {
    const h = await identityHarness();
    const admin = await h.staff(["system_administrator"], { name: "admin" });
    const f = await h.family({ name: "ouer" });
    const view = await h.identity.forBackOffice.supportUserLookup({ actor: admin.actor, email: " Ouer@example.test" });
    expect(view).toMatchObject({ userId: f.parent.userId, email: "ouer@example.test", signInMethods: ["password"], isChild: false, erased: false });
    expect(JSON.stringify(view)).not.toMatch(/profile_|Correct-horse/);
    expect(await h.identity.forBackOffice.supportUserLookup({ actor: admin.actor, userId: f.child })).toMatchObject({ isChild: true, email: null });
    expect(await h.identity.forBackOffice.supportUserLookup({ actor: admin.actor, email: "niemand@example.test" })).toBeNull();
  });
});

describe("account erasure (6.4, I29, I39, I59–I61)", () => {
  async function dueFor(options: { staffParent?: boolean } = {}) {
    const h = await identityHarness();
    const app = h.identity.forLearnerApp;
    const f = await h.family({ children: 2 });
    const link = async (childId: string, brandId: string) => {
      const { code } = await app.issueLinkCode({ actor: { ...f.parent, brandId }, childId });
      const r = await app.redeemLinkCode(new TestDevice().redemption(code, brandId));
      if (r.outcome !== "linked") throw new Error();
      return r.linkId;
    };
    const [gone, survivor] = f.children as [UserId, UserId];
    const links = { gone: await link(gone, BRAND), survivorHere: await link(survivor, BRAND), survivorElsewhere: await link(survivor, "brand_2") };
    if (options.staffParent) {
      const user = (await h.repos().users.find(f.parent.userId))!;
      user.setStaffPermissions(["moderator"], h.clock.now());
      await h.repos().users.save(user);
    }
    const due = { actor: system, deletionId: "del_1", brandId: BRAND, children: f.children, usersToErase: [f.parent.userId, gone], finalDelivery: { userId: f.parent.userId, language: "af" } };
    return { h, f, links, due, erase: () => h.identity.forWorker.eraseIdentityData(due) };
  }

  it("removes this brand's links and the listed people, keeps the survivor's other brand, and is done once", async () => {
    const { h, f, links, erase } = await dueFor();
    await erase();
    await erase();
    expect(await h.repos().devices.find(links.gone)).toBeUndefined();
    expect(await h.repos().devices.find(links.survivorHere)).toBeUndefined();
    expect((await h.repos().devices.find(links.survivorElsewhere))?.isActive).toBe(true);
    expect(await h.provider.findProfile(f.profileRef)).toBeNull();
    expect(await h.identity.forAccount.getEmailAddress(f.parent.userId)).toBeNull();
    expect((await h.identity.forResolver.authenticate({ headers: f.headers }, WEB)).principal.kind).toBe("anonymous");
    expect(h.events("UserErased")).toHaveLength(2);
    expect(h.events("LinkedDeviceDeleted")).toHaveLength(2);
    expect(h.events("IdentityErasureCompleted")).toEqual([{ deletionId: "del_1", finalDeliveryId: "delivery_del_1" }]);
    expect(await h.identity.forNotifications.takeDelivery("delivery_del_1")).toMatchObject({ send: true, kind: "accountDeleted", recipient: "parent@example.test", link: null });

    // A fresh start: the same address becomes another person.
    const ref = h.provider.addProfile({ email: "parent@example.test", password: "x" });
    const { principal } = await h.identity.forResolver.authenticate({ headers: h.provider.signIn(ref, WEB).headers }, WEB);
    expect(principal.kind === "user" && principal.userId).not.toBe(f.parent.userId);
  });

  it("finishes after the connection dies right after the provider deleted the profile", async () => {
    const { h, f, erase } = await dueFor();
    h.provider.failAfterNext = "deleteProfile";
    await expect(erase()).rejects.toThrow("connection lost");
    expect(h.events("IdentityErasureCompleted")).toEqual([]);
    expect((await h.repos().users.find(f.parent.userId))?.isErased).toBe(true);
    await erase();
    expect(h.events("UserErased")).toHaveLength(2);
    expect(h.events("IdentityErasureCompleted")).toHaveLength(1);
    expect((await h.identity.forNotifications.takeDelivery("delivery_del_1")).send).toBe(true);
  });

  it("a staff parent keeps everything but this brand's sign-ins", async () => {
    const { h, f, erase } = await dueFor({ staffParent: true });
    const elsewhere = h.provider.signIn(f.profileRef, { app: "web", brand: "brand_2" });
    const office = h.provider.signIn(f.profileRef, { app: "backOffice" });
    await erase();
    const { authenticate } = h.identity.forResolver;
    expect((await authenticate({ headers: f.headers }, WEB)).principal.kind).toBe("anonymous");
    expect((await authenticate({ headers: elsewhere.headers }, { app: "web", brand: "brand_2" })).principal.kind).toBe("user");
    expect((await authenticate({ headers: office.headers }, { app: "backOffice" })).principal.kind).toBe("user");
    expect(await h.identity.forBackOfficeResolver.getCurrentPermissions(f.parent.userId)).toEqual(["moderator"]);
    expect(h.events("IdentityErasureCompleted")).toHaveLength(1);
  });
});

describe("housekeeping (6.5)", () => {
  it("purges codes a day after they ran out, and what else has expired", async () => {
    const h = await identityHarness();
    const f = await h.family();
    const app = h.identity.forLearnerApp;
    const { code } = await app.issueLinkCode({ actor: f.parent, childId: f.child });
    await app.issueSignInChallenge({ linkId: "l", ipAddress: "203.0.113.7" });
    const purge = () => h.identity.forWorker.purgeExpiredSecrets({ actor: system });
    h.clock.advance(15 * 60_000 + 86_400_000);
    expect(await purge()).toMatchObject({ linkCodes: 0, challenges: 1 });
    h.clock.advance(1);
    expect(await purge()).toMatchObject({ linkCodes: 1, challenges: 0 });
    expect((await app.redeemLinkCode(new TestDevice().redemption(code))).outcome).toBe("codeNotValid");
    await expect(h.identity.forWorker.purgeExpiredSecrets({ actor: f.parent })).rejects.toThrow("error.not_authorised");
    expect(await h.identity.forWorker.checkSigningKeys({ actor: system })).toEqual([]);
  });
});
