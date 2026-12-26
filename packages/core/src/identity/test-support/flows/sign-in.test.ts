import { describe, expect, it } from "vitest";
import { ANDROID, BRAND, identityHarness, WEB } from "../harness.js";

const MINUTE = 60_000;

describe("authenticate (I48, I53, I62)", () => {
  it("creates the User a failed hook left out, once, and announces it once", async () => {
    const h = await identityHarness();
    const ref = h.provider.addProfile({ email: "a@example.test", password: "x" });
    const { headers } = h.provider.signIn(ref, WEB);
    const [a, b] = await Promise.all([h.identity.forResolver.authenticate({ headers }, WEB), h.identity.forResolver.authenticate({ headers }, WEB)]);
    expect(a.principal).toEqual(b.principal);
    expect(h.events("UserRegistered")).toEqual([{ userId: a.principal.kind === "user" && a.principal.userId, brandId: BRAND, app: "web" }]);
    expect(JSON.stringify(a.principal)).not.toContain(ref);
  });

  it("a sign-in works only where it was made: one person, five places", async () => {
    const h = await identityHarness();
    const ref = h.provider.addProfile({ email: "a@example.test", password: "x" });
    const scopes = [WEB, ANDROID, { app: "web", brand: "brand_2" }, { app: "android", brand: "brand_2" }, { app: "backOffice" }] as const;
    const signIns = scopes.map((s) => h.provider.signIn(ref, s));
    for (const [i, made] of signIns.entries()) {
      for (const [j, used] of scopes.entries()) {
        const { principal } = await h.identity.forResolver.authenticate({ headers: made.headers }, used);
        expect(principal.kind).toBe(i === j ? "user" : "anonymous");
      }
    }
  });

  it("refuses a request with a parent and a child credential", async () => {
    const h = await identityHarness();
    const f = await h.family();
    await expect(h.identity.forResolver.authenticate({ headers: f.headers, childAccessToken: "anything" }, WEB)).rejects.toThrow("error.auth.mixed_credentials");
  });
});

describe("email proven and linking (I24, I51)", () => {
  it("Google on somebody else's unproven registration removes their password and their links", async () => {
    const h = await identityHarness();
    const hooks = h.identity.providerHooks;
    const profileRef = h.provider.addProfile({ email: "victim@example.test", password: "attackers", emailVerified: false });
    await hooks.userCreated({ profileRef, scope: WEB });
    await hooks.emailRequested({ profileRef, kind: "verifyEmail", link: "https://x.test/#token=t", scope: WEB, language: "af" });
    const [{ deliveryId }] = h.events<{ deliveryId: string }>("EmailVerificationRequested") as [{ deliveryId: string }];
    expect((await h.identity.forNotifications.takeDelivery(deliveryId)).send).toBe(true);
    await hooks.methodLinking({ profileRef, method: "google", googleEmailVerified: true, scope: WEB });
    expect(await h.provider.findProfile(profileRef)).toMatchObject({ emailVerified: true, methods: [] }); // the provider adds Google next
    expect(await h.identity.forNotifications.takeDelivery(deliveryId)).toEqual({ send: false });
  });

  it("Google joins a proven password and both stay", async () => {
    const h = await identityHarness();
    const profileRef = h.provider.addProfile({ email: "a@example.test", password: "x" });
    await h.identity.providerHooks.methodLinking({ profileRef, method: "google", googleEmailVerified: true, scope: WEB });
    expect((await h.provider.findProfile(profileRef))?.methods).toEqual(["password"]);
    await expect(h.identity.providerHooks.methodLinking({ profileRef, method: "google", googleEmailVerified: false, scope: WEB })).rejects.toThrow("error.auth.method_not_linked");
  });
});

describe("re-authentication (AC-A1d, I49)", () => {
  it("a password makes exactly this sign-in fresh; a wrong one doesn't; ten wrong ones pause it", async () => {
    const h = await identityHarness();
    const f = await h.family();
    const other = h.provider.signIn(f.profileRef, WEB);
    h.clock.advance(60 * MINUTE);
    const re = (password: string) => h.identity.forLearnerApp.reauthenticate({ actor: f.parent, password });
    expect(await re("wrong")).toEqual({ outcome: "notConfirmed" });
    expect(await re("Correct-horse-9")).toEqual({ outcome: "confirmed", authenticatedAt: h.clock.now() });
    const at = async (headers: Headers) => {
      const { principal } = await h.identity.forResolver.authenticate({ headers }, WEB);
      return principal.kind === "user" ? principal.authenticatedAt : null;
    };
    expect(await at(f.headers)).toEqual(h.clock.now());
    expect((await at(other.headers))?.getTime()).toBe(h.clock.now().getTime() - 60 * MINUTE);
    for (let i = 0; i < 9; i++) await re("wrong");
    expect(await re("Correct-horse-9")).toEqual({ outcome: "tryAgainLater" });
  });

  it("Google: needs its own recent auth_time and the same Google account", async () => {
    const h = await identityHarness();
    const f = await h.family({ method: "google" });
    h.clock.advance(60 * MINUTE);
    const confirm = h.identity.providerHooks.googleReauthenticated;
    const base = { signInId: f.parent.signInId, sameGoogleAccount: true, authTime: h.clock.now() };
    for (const bad of [{ authTime: null }, { sameGoogleAccount: false }, { authTime: new Date(h.clock.now().getTime() - 6 * MINUTE) }]) {
      await expect(confirm({ ...base, ...bad })).rejects.toThrow("error.auth.reauthentication_failed");
    }
    await confirm(base);
    const { principal } = await h.identity.forResolver.authenticate({ headers: f.headers }, WEB);
    expect(principal.kind === "user" && principal.authenticatedAt).toEqual(h.clock.now());
  });
});

describe("emails (I63)", () => {
  it("wait encrypted; events carry only an ID; a newer link replaces the older", async () => {
    const h = await identityHarness();
    const profileRef = h.provider.addProfile({ email: "a@example.test", password: "x" });
    const ask = (link: string) => h.identity.providerHooks.emailRequested({ profileRef, kind: "resetPassword", link, scope: { app: "web", brand: "brand_2" }, language: "en" });
    await ask("https://x.test/#token=eerste");
    await ask("https://x.test/#token=tweede");
    const [first, second] = h.events<{ deliveryId: string }>("PasswordResetRequested");
    const { takeDelivery, finishDelivery } = h.identity.forNotifications;
    expect(await takeDelivery(first!.deliveryId)).toEqual({ send: false });
    expect(await takeDelivery(second!.deliveryId)).toEqual({ send: true, kind: "resetPassword", recipient: "a@example.test", link: "https://x.test/#token=tweede", brandId: "brand_2", language: "en" });
    const stored = JSON.stringify([h.uow.outbox.delivered, await h.repos().emailDeliveries.find(second!.deliveryId)]);
    for (const secret of ["a@example.test", "tweede"]) expect(stored).not.toContain(secret);
    expect((await takeDelivery(second!.deliveryId)).send).toBe(true); // a restart mid-send may ask again
    await finishDelivery(second!.deliveryId, "sent");
    expect(await takeDelivery(second!.deliveryId)).toEqual({ send: false });
    await ask("https://x.test/#token=derde");
    h.clock.advance(60 * MINUTE);
    expect(await takeDelivery(h.events<{ deliveryId: string }>("PasswordResetRequested")[2]!.deliveryId)).toEqual({ send: false });
  });

  it("'forgot password' for a Google User sends no link", async () => {
    const h = await identityHarness();
    const profileRef = h.provider.addProfile({ email: "g@example.test", google: true });
    await h.identity.providerHooks.emailRequested({ profileRef, kind: "resetPassword", link: "https://x.test/#token=t", scope: WEB, language: "af" });
    expect(h.events("PasswordResetRequested")).toEqual([]);
    const [{ deliveryId }] = h.events<{ deliveryId: string }>("GoogleSignInNoticeRequested") as [{ deliveryId: string }];
    expect(await h.identity.forNotifications.takeDelivery(deliveryId)).toMatchObject({ send: true, link: null });
  });
});
