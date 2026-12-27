import { describe, expect, it } from "vitest";
import { handOverRef } from "../../domain/hand-over/hand-over-ref.js";
import { ANDROID, BRAND, identityHarness, type IdentityHarness, WEB } from "../harness.js";

const DAY = 86_400_000;

async function handedOver(h: IdentityHarness, app: "web" | "android" = "web") {
  const f = await h.family({ children: 2, scope: app === "web" ? WEB : ANDROID });
  const { handOverToken } = await h.identity.forLearnerApp.handOver({ actor: f.parent });
  const renew = (token = handOverToken, childId: string = f.child, brandId = BRAND, as: "web" | "android" = app) =>
    h.identity.forLearnerApp.renewHandOverAccess({ handOverToken: token, childId, brandId, app: as });
  return { ...f, handOverToken, renew, issuedAt: h.clock.now() };
}

describe("child mode on a parent's app (AC-A11, I41, I55)", () => {
  it("web: the parent's sign-in stops, the token alone reaches only the picker, a child gets in and a sibling can take over", async () => {
    const h = await identityHarness();
    const { authenticate } = h.identity.forResolver;
    const f = await handedOver(h);
    expect((await authenticate({ headers: f.headers }, WEB)).principal).toEqual({ kind: "anonymous" });
    expect((await authenticate({ headers: new Headers(), handOverToken: f.handOverToken }, WEB)).principal).toEqual({
      kind: "profilePicker",
      brandId: BRAND,
      accountId: f.accountId,
      children: f.children,
    });
    for (const childId of f.children) {
      const r = await f.renew(undefined, childId);
      if (r.outcome !== "renewed") throw new Error(r.outcome);
      const { principal } = await authenticate({ headers: new Headers(), childAccessToken: r.accessToken, handOverToken: r.handOverToken }, WEB);
      expect(principal).toMatchObject({ kind: "child", userId: childId, via: { method: "handOver" } });
      if (principal.kind !== "child") throw new Error();
      expect(await h.identity.forPrep.isSignInMethodLive(h.childActor(principal.userId, f.accountId, principal.via))).toBe(true);
    }
    const stranger = await h.family({ name: "stranger" });
    expect(await f.renew(undefined, stranger.child)).toEqual({ outcome: "notLinked", handOverGoesOn: true });
  });

  it("Android: the parent's sign-in stays, unless the phone can't lock it away", async () => {
    const h = await identityHarness();
    const f = await handedOver(h, "android");
    expect((await h.identity.forResolver.authenticate({ headers: f.headers }, ANDROID)).principal.kind).toBe("user");
    h.clock.advance(20 * DAY);
    expect((await f.renew()).outcome).toBe("renewed");
    const other = await h.family({ name: "nolock", scope: ANDROID });
    const r = await h.identity.forLearnerApp.handOver({ actor: other.parent, endParentSignIn: true });
    expect(r.parentSignInEnded).toBe(true);
    expect((await h.identity.forResolver.authenticate({ headers: other.headers }, ANDROID)).principal.kind).toBe("anonymous");
  });

  it("web: thirty days, sliding with use; the issue time never moves", async () => {
    const h = await identityHarness();
    const f = await handedOver(h);
    let token = f.handOverToken;
    for (let i = 0; i < 3; i++) {
      h.clock.advance(29 * DAY);
      const r = await f.renew(token);
      if (r.outcome !== "renewed") throw new Error(`renewal ${i}: ${r.outcome}`);
      token = r.handOverToken;
    }
    const v = await h.deps.tokens.verify(token, { purpose: "handOver", brandId: BRAND });
    expect(v.valid && v.claims.issuedAt).toEqual(f.issuedAt);
    h.clock.advance(30 * DAY + 1000);
    expect((await f.renew(token)).outcome).toBe("notLinked");
  });

  it.each<[string, (h: IdentityHarness, f: Awaited<ReturnType<typeof handedOver>>) => Promise<unknown> | unknown]>([
    ["signs out everywhere", (h, f) => h.identity.providerHooks.signedOutEverywhere({ profileRef: f.profileRef, scope: WEB, at: h.clock.now() })],
    ["resets the password", (h, f) => h.identity.providerHooks.passwordReset({ profileRef: f.profileRef, scope: WEB, at: h.clock.now() })],
    ["is removed from the account", (h, f) => h.accounts.removeParent(f.parent.userId, f.accountId)],
    [
      "is removed and joins again",
      (h, f) => {
        h.accounts.removeParent(f.parent.userId, f.accountId);
        h.accounts.addParent(f.parent.userId, f.accountId, h.clock.now());
      },
    ],
    // Slaag's own write never happened: the missing sign-in alone must be enough (finding 6).
    ["loses the sign-in while Identity's write failed", (h, f) => h.provider.endSignIns(f.profileRef, h.clock.now())],
  ])("ends when the parent %s", async (_what, act) => {
    const h = await identityHarness();
    const f = await handedOver(h);
    const child = h.childActor(f.child, f.accountId, { method: "handOver", handOverRef: handOverRef({ parentUserId: f.parent.userId, issuedAt: f.issuedAt, signInId: f.parent.signInId }) });
    h.clock.advance(1000);
    expect((await f.renew()).outcome).toBe("renewed");
    await act(h, f);
    expect(await f.renew()).toEqual({ outcome: "notLinked", handOverGoesOn: false });
    expect(await h.identity.forPrep.isSignInMethodLive(child)).toBe(false);
  });

  it("ends for a child who left the account, not for the sibling", async () => {
    const h = await identityHarness();
    const f = await handedOver(h);
    h.accounts.removeChild(f.child, BRAND);
    expect(await f.renew()).toEqual({ outcome: "notLinked", handOverGoesOn: true });
    expect((await f.renew(undefined, f.children[1])).outcome).toBe("renewed");
  });

  it("a replay of an old sign-out doesn't end a later hand-over", async () => {
    const h = await identityHarness();
    const f = await handedOver(h);
    await h.identity.providerHooks.signedOutEverywhere({ profileRef: f.profileRef, scope: WEB, at: new Date(f.issuedAt.getTime() - 1000) });
    expect((await f.renew()).outcome).toBe("renewed");
  });

  it("suspended: a token for syncing only, and back to normal without a new hand-over (I57)", async () => {
    const h = await identityHarness();
    const f = await handedOver(h);
    h.accounts.suspended.add(f.accountId);
    const r = await f.renew();
    if (r.outcome !== "suspended") throw new Error(r.outcome);
    expect((await h.identity.forResolver.authenticate({ headers: new Headers(), childAccessToken: r.accessToken }, WEB)).principal).toMatchObject({ kind: "child", syncOnly: true });
    h.accounts.suspended.clear();
    expect((await f.renew(r.handOverToken)).outcome).toBe("renewed");
  });

  it("answers nothing when Account can't be reached: no token, no 'not linked'", async () => {
    const h = await identityHarness();
    const f = await handedOver(h);
    h.accounts.unreachable = true;
    await expect(f.renew()).rejects.toThrow("unreachable");
  });

  it("works only in its own brand and app, and never as an access token", async () => {
    const h = await identityHarness();
    const f = await handedOver(h);
    expect((await f.renew(undefined, f.child, "brand_2")).outcome).toBe("notLinked");
    expect((await f.renew(undefined, f.child, BRAND, "android")).outcome).toBe("notLinked");
    const { authenticate } = h.identity.forResolver;
    expect((await authenticate({ headers: new Headers(), childAccessToken: f.handOverToken }, WEB)).principal.kind).toBe("anonymous");
    expect((await authenticate({ headers: new Headers(), handOverToken: f.handOverToken }, ANDROID)).principal.kind).toBe("anonymous");
  });

  it("only a parent hands over, and a new sign-in ends what the old hand-over held", async () => {
    const h = await identityHarness();
    const f = await handedOver(h);
    await expect(h.identity.forLearnerApp.handOver({ actor: h.childActor(f.child, f.accountId, { method: "linkedDevice", deviceId: "x" }) })).rejects.toThrow("error.auth.parent_only");
    await expect(h.identity.forLearnerApp.handOver({ actor: { ...f.parent, children: [] } })).rejects.toThrow("error.hand_over.no_children");
    await h.identity.forLearnerApp.endReplacedHandOver({ handOverToken: f.handOverToken, brandId: BRAND });
    expect((await f.renew()).outcome).toBe("notLinked");
  });
});
