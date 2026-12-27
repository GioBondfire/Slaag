import { identitySchema, systemSchema } from "@slaag/db";
import { eq } from "@slaag/db/orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ChildActor } from "../../../shared/kernel/actor.js";
import { SYSTEM } from "../../../shared/kernel/actor.js";
import { handOverRef } from "../../domain/hand-over/hand-over-ref.js";
import { TestDevice } from "../device.js";
import { emptyIdentityTables, newKeys, OTHER_WEB, PASSWORD, postgresHarness, WEB } from "../postgres-harness.js";

/**
 * The vertical slice of IDENTITY-MODULE-STRUCTURE.md on PostgreSQL, with failure injection. Real:
 * Better Auth, tokens, crypto, repositories, counters. Stand-ins: Account, Billing, and Prep's
 * "start a session" (its liveness call only).
 */
type Harness = Awaited<ReturnType<typeof postgresHarness>>;
const system = SYSTEM("test");

describe.skipIf(!process.env.DATABASE_URL)("identity vertical slice on PostgreSQL", () => {
  const open: Harness[] = [];
  const start = async (options?: Parameters<typeof postgresHarness>[0]) => {
    const h = await postgresHarness(options);
    open.push(h);
    return h;
  };
  beforeEach(async () => {
    const h = await postgresHarness();
    await emptyIdentityTables(h.db);
    await h.close();
  });
  afterEach(async () => {
    await Promise.all(open.splice(0).map((h) => h.close()));
  });

  async function family(h: Harness, email = "ouer@example.test") {
    const browser = await h.signUp(email);
    return { browser, email, ...(await h.onboard(browser)) };
  }
  async function link(h: Harness, f: Awaited<ReturnType<typeof family>>, device = new TestDevice()) {
    const { code } = await h.identity.forLearnerApp.issueLinkCode({ actor: f.parent, childId: f.child });
    const r = await h.identity.forLearnerApp.redeemLinkCode(device.redemption(code, f.parent.brandId));
    if (r.outcome !== "linked") throw new Error(r.outcome);
    return { device, code, linkId: r.linkId, accessToken: r.accessToken };
  }
  async function signIn(h: Harness, l: { device: TestDevice; linkId: string }, brandId = "slaag") {
    const app = h.identity.forLearnerApp;
    const c = await app.issueSignInChallenge({ linkId: l.linkId, ipAddress: "203.0.113.9" });
    if (c.outcome !== "issued") throw new Error(c.outcome);
    return app.signInWithLinkedDevice({ linkId: l.linkId, brandId, challenge: c.challenge, payloadVersion: 1, signature: l.device.sign(c.challenge, l.linkId, brandId) });
  }
  const childVia = (f: Awaited<ReturnType<typeof family>>, linkId: string): ChildActor => ({ kind: "child", userId: f.child, accountId: f.accountId, brandId: "slaag", via: { method: "linkedDevice", deviceId: linkId } });

  it("sign-up → child → code → link → background sign-in → live → unlinked from a second browser", async () => {
    const h = await start();
    const f = await family(h);
    const l = await link(h, f);
    const r = await signIn(h, l);
    if (r.outcome !== "signedIn") throw new Error(r.outcome);
    const { principal } = await h.identity.forResolver.authenticate({ headers: new Headers(), childAccessToken: r.accessToken }, WEB);
    expect(principal).toMatchObject({ kind: "child", userId: f.child });
    expect(await h.identity.forPrep.isSignInMethodLive(childVia(f, l.linkId))).toBe(true);

    // The sibling's link on another device stays through everything below.
    const sibling = await h.identity.forAccount.createChildUser();
    h.accounts.addChild(sibling, f.accountId, "slaag");
    const l2 = await link(h, { ...f, child: sibling, parent: { ...f.parent, children: [f.child, sibling] } }, new TestDevice(undefined, "android"));

    const second = h.client(WEB);
    await second.post("/sign-in/email", { email: f.email, password: PASSWORD });
    const other = await h.identity.forResolver.authenticate({ headers: second.headers() }, WEB);
    if (other.principal.kind !== "user") throw new Error();
    await h.identity.forLearnerApp.unlinkDevice({ actor: { ...f.parent, signInId: other.principal.signIn.signInId }, linkId: l.linkId });
    expect(await h.identity.forPrep.isSignInMethodLive(childVia(f, l.linkId))).toBe(false);
    expect((await signIn(h, l)).outcome).toBe("notLinked");
    expect((await signIn(h, l2)).outcome).toBe("signedIn");
    expect((await h.identity.forParentScreens.getLinkedDevices({ actor: { ...f.parent, children: [f.child, sibling] } })).map((d) => d.linkId)).toEqual([l2.linkId]);
    expect((await h.db.select().from(systemSchema.outbox)).filter((e) => ["DeviceLinked", "DeviceRevoked"].includes(e.type)).map((e) => e.type)).toEqual(["DeviceLinked", "DeviceLinked", "DeviceRevoked"]);
  });

  it("a crash between Better Auth's commit and Identity's write: the next request repairs it, once (I62)", async () => {
    const h = await start({ hooks: (hooks) => ({ ...hooks, userCreated: async () => Promise.reject(new Error("crash")) }) });
    const browser = await h.signUp("ouer@example.test"); // emailProven repairs already
    await h.db.delete(identitySchema.users); // the worst case: nothing of ours was saved
    const results = await Promise.all(Array.from({ length: 6 }, () => browser.principal()));
    expect(new Set(results.map((p) => p.kind === "user" && p.userId)).size).toBe(1);
    expect(results[0]?.kind).toBe("user");
    expect(await h.db.select().from(identitySchema.users)).toHaveLength(1);
  });

  it("a crash after the provider ended the sign-ins, before Identity noted it: hand-overs end anyway (finding 6)", async () => {
    const h = await start({ hooks: (hooks) => ({ ...hooks, passwordReset: async () => Promise.reject(new Error("crash")) }) });
    const f = await family(h);
    const { handOverToken } = await h.identity.forLearnerApp.handOver({ actor: f.parent });
    const renew = () => h.identity.forLearnerApp.renewHandOverAccess({ handOverToken, childId: f.child, brandId: "slaag", app: "web" });
    expect((await renew()).outcome).toBe("renewed");
    expect((await f.browser.principal()).kind).toBe("anonymous"); // web hand-over ended the parent's cookie
    const endedAt = async () => (await h.db.select().from(identitySchema.users).where(eq(identitySchema.users.id, f.parent.userId)))[0]?.signInsEndedAt;
    const before = await endedAt(); // from proving the address
    await f.browser.post("/request-password-reset", { email: f.email });
    const mail = await h.email("PasswordResetRequested");
    await f.browser.post("/reset-password", { token: mail?.token, newPassword: "heeltemal nuwe wagwoord" });
    expect(await endedAt()).toEqual(before); // our write really was lost
    expect((await renew()).outcome).toBe("notLinked");
    const ref = handOverRef({ parentUserId: f.parent.userId, issuedAt: new Date(), signInId: f.parent.signInId });
    expect(await h.identity.forPrep.isSignInMethodLive({ ...childVia(f, ""), via: { method: "handOver", handOverRef: ref } })).toBe(false);
  });

  it("many devices race for one code: one link; the same device racing itself gets its link back", async () => {
    const h = await start();
    const f = await family(h);
    const { code } = await h.identity.forLearnerApp.issueLinkCode({ actor: f.parent, childId: f.child });
    const devices = Array.from({ length: 6 }, () => new TestDevice());
    const results = await Promise.all([...devices, ...devices].map((d, i) => h.identity.forLearnerApp.redeemLinkCode(d.redemption(code, "slaag", `203.0.113.${i}`))));
    const winners = results.map((r, i) => ({ r, i })).filter(({ r }) => r.outcome === "linked");
    expect(winners).toHaveLength(1);
    const winner = winners[0]!.i % 6;
    results.forEach((r, i) => expect(r.outcome).toBe(i === winners[0]!.i ? "linked" : i % 6 === winner ? "alreadyLinked" : "codeNotValid"));
    expect(await h.db.select().from(identitySchema.linkedDevices)).toHaveLength(1);
  });

  it("forty parallel guesses from one address, on two servers: ten are looked at (finding 9)", async () => {
    const keys = newKeys();
    const [a, b] = await Promise.all([start({ keys }), start({ keys })]);
    const guesses = await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? a : b).identity.forLearnerApp.redeemLinkCode(new TestDevice().redemption("ABCD-EFGH", "slaag", "198.51.100.9"))));
    expect(guesses.filter((g) => g.outcome === "codeNotValid")).toHaveLength(10);
    expect(guesses.filter((g) => g.outcome === "tryAgain")).toHaveLength(30);
  });

  it("one challenge answered twelve times at once signs in once (I65)", async () => {
    const h = await start();
    const f = await family(h);
    const l = await link(h, f);
    const app = h.identity.forLearnerApp;
    const c = await app.issueSignInChallenge({ linkId: l.linkId, ipAddress: "203.0.113.9" });
    if (c.outcome !== "issued") throw new Error();
    const answer = { linkId: l.linkId, brandId: "slaag", challenge: c.challenge, payloadVersion: 1, signature: l.device.sign(c.challenge, l.linkId, "slaag") };
    const results = await Promise.all(Array.from({ length: 12 }, () => app.signInWithLinkedDevice(answer)));
    expect(results.filter((r) => r.outcome === "signedIn")).toHaveLength(1);
  });

  it("two parents issue codes for one child at the same time: one stays live", async () => {
    const h = await start();
    const f = await family(h);
    await Promise.all(Array.from({ length: 5 }, () => h.identity.forLearnerApp.issueLinkCode({ actor: f.parent, childId: f.child })));
    const codes = await h.db.select().from(identitySchema.deviceLinkCodes);
    expect(codes.filter((c) => c.state === "issued")).toHaveLength(1);
    expect(codes).toHaveLength(5);
  });

  it("the I56 overlap: a session may start just before an unlink commits; none after", async () => {
    const h = await start();
    const f = await family(h);
    const l = await link(h, f);
    const live = () => h.identity.forPrep.isSignInMethodLive(childVia(f, l.linkId));
    // Hold the unlink open on its own connection, as if it were about to commit.
    const conn = await h.pool.connect();
    await conn.query("begin");
    await conn.query("update identity.linked_devices set revoked_at = now(), revocation_reason = 'removedByParent' where id = $1", [l.linkId]);
    const before = await live();
    await conn.query("commit");
    conn.release();
    expect(before).toBe(true); // passed the check: that session counts
    expect(await live()).toBe(false);
  });

  it("a child removed while a code is redeemed: never an active link afterwards, no deadlock", async () => {
    const h = await start();
    const f = await family(h);
    for (let i = 0; i < 6; i++) {
      const child = await h.identity.forAccount.createChildUser();
      const parent = { ...f.parent, children: [child] };
      const { code } = await h.identity.forLearnerApp.issueLinkCode({ actor: parent, childId: child });
      await Promise.all([
        h.identity.forLearnerApp.redeemLinkCode(new TestDevice().redemption(code, "slaag")),
        h.identity.forWorker.unlinkRemovedChildDevices({ actor: system, childId: child }),
        h.identity.forLearnerApp.issueLinkCode({ actor: parent, childId: child }).catch(() => undefined),
      ]);
      expect(await h.identity.forParentScreens.getLinkedDevices({ actor: parent })).toEqual([]);
      const codes = await h.db.select().from(identitySchema.deviceLinkCodes).where(eq(identitySchema.deviceLinkCodes.childId, child));
      expect(codes.filter((c) => c.state === "issued")).toEqual([]);
    }
  });

  it("a parent removed while they issue a code: never a usable code afterwards, in any order (I54)", async () => {
    const h = await start();
    const f = await family(h);
    const existing = await link(h, f);
    for (let i = 0; i < 6; i++) {
      h.accounts.addParent(f.parent.userId, f.accountId, new Date(Date.now() - 1));
      const issuing = h.identity.forLearnerApp.issueLinkCode({ actor: f.parent, childId: f.child }).catch(() => null);
      await new Promise((r) => setTimeout(r, i * 2));
      h.accounts.removeParent(f.parent.userId, f.accountId);
      const [issued] = await Promise.all([issuing, h.identity.forWorker.cancelRemovedParentCodes({ actor: system, parentId: f.parent.userId, accountId: f.accountId })]);
      if (issued) expect((await h.identity.forLearnerApp.redeemLinkCode(new TestDevice().redemption(issued.code, "slaag"))).outcome).toBe("codeNotValid");
    }
    expect((await signIn(h, existing)).outcome).toBe("signedIn");
  });

  it("suspended account: devices still sign in, a hand-over gets a sync-only token (I57)", async () => {
    const h = await start();
    const f = await family(h);
    const l = await link(h, f);
    h.accounts.suspended.add(f.accountId);
    expect((await signIn(h, l)).outcome).toBe("signedIn"); // the resolver reads the account's access live
    const { handOverToken } = await h.identity.forLearnerApp.handOver({ actor: f.parent });
    const r = await h.identity.forLearnerApp.renewHandOverAccess({ handOverToken, childId: f.child, brandId: "slaag", app: "web" });
    if (r.outcome !== "suspended") throw new Error(r.outcome);
    const { principal } = await h.identity.forResolver.authenticate({ headers: new Headers(), childAccessToken: r.accessToken }, WEB);
    expect(principal).toMatchObject({ kind: "child", syncOnly: true });
  });

  it("erasure: another brand's link survives, the address is free, a repeat changes nothing", async () => {
    const h = await start();
    const f = await family(h);
    const here = await link(h, f);
    const elsewhere = await link(h, { ...f, parent: { ...f.parent, brandId: "ander" } });
    const elsewhereBrowser = h.client(OTHER_WEB);
    await elsewhereBrowser.post("/sign-in/email", { email: f.email, password: PASSWORD });
    const due = { actor: system, deletionId: "del_1", accountId: f.accountId, brandId: "slaag", children: [f.child], usersToErase: [f.parent.userId], finalDelivery: { userId: f.parent.userId, language: "af" } };
    await Promise.all([h.identity.forWorker.eraseIdentityData(due), h.identity.forWorker.eraseIdentityData(due).catch(() => undefined)]);
    await h.identity.forWorker.eraseIdentityData(due);
    expect((await h.db.select().from(identitySchema.linkedDevices)).map((d) => d.id)).toEqual([elsewhere.linkId]);
    expect((await signIn(h, here)).outcome).toBe("notLinked");
    expect((await signIn(h, elsewhere, "ander")).outcome).toBe("signedIn");
    for (const t of ["sign_in_profile", "sign_in_method", "sign_in", "verification"]) expect((await h.pool.query(`select 1 from identity.${t}`)).rowCount).toBe(0);
    expect((await elsewhereBrowser.principal()).kind).toBe("anonymous");
    expect(await h.events("IdentityErasureCompleted")).toHaveLength(1);
    expect(await h.events("UserErased")).toHaveLength(1);
    expect(await h.identity.forNotifications.takeDelivery("delivery_del_1")).toMatchObject({ send: true, recipient: f.email });
    const again = await (await h.signUp(f.email)).principal();
    expect(again.kind === "user" && again.userId).not.toBe(f.parent.userId);
  });

  it("two administrators remove each other at once: one stays (I61)", async () => {
    const h = await start();
    const admins: string[] = [];
    for (const email of ["a@example.test", "b@example.test"]) {
      const p = await (await h.signUp(email)).principal();
      if (p.kind === "user") admins.push(p.userId);
    }
    await h.db.update(identitySchema.users).set({ staffPermissions: ["system_administrator"], backOfficeActivatedAt: new Date() });
    const [a, b] = admins as [string, string];
    const change = (by: string, userId: string) => h.identity.forBackOffice.changeBackOfficePermissions({ actor: { kind: "staff", userId: by as never, permissions: ["system_administrator"] }, userId: userId as never, permissions: [] });
    const both = await Promise.allSettled([change(a, b), change(b, a)]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await h.db.select().from(identitySchema.staffPermissionChanges)).toHaveLength(1);
  });

  it("the context roles can't read each other's tables, and Identity's can do its own work", async () => {
    const h = await start();
    const as = async (role: string, query: string) => {
      const conn = await h.pool.connect();
      try {
        await conn.query("begin");
        await conn.query(`set local role ${role}`);
        await conn.query(query);
        return "ok";
      } catch (err) {
        return (err as { code: string }).code;
      } finally {
        await conn.query("rollback");
        conn.release();
      }
    };
    const DENIED = "42501";
    expect(await as("slaag_identity", "select 1 from identity.users")).toBe("ok");
    expect(await as("slaag_identity", "insert into identity.deleted_links (link_id, deleted_at) values ('x', now())")).toBe("ok");
    expect(await as("slaag_identity", "delete from system.usage_limits")).toBe("ok");
    expect(await as("slaag_identity", "select 1 from content.problem_reports")).toBe(DENIED);
    expect(await as("slaag_identity", "select 1 from system.outbox")).toBe(DENIED);
    expect(await as("slaag_content", "select 1 from identity.users")).toBe(DENIED);
    expect(await as("slaag_content", "select 1 from identity.sign_in")).toBe(DENIED);
  });
});
