import { identitySchema } from "@slaag/db";
import { eq } from "@slaag/db/orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../../../test-support/fake-google.js";
import { ANDROID, emptyIdentityTables, GOOGLE_CLIENT, OFFICE, ORIGINS, OTHER_WEB, PASSWORD, postgresHarness, WEB } from "../../../test-support/postgres-harness.js";
import { SYSTEM } from "../../../../shared/kernel/actor.js";

/**
 * Better Auth behind Slaag's port, on PostgreSQL: the six early build checks of
 * IDENTITY-MODULE-STRUCTURE.md and the sign-in rules that depend on the library.
 */
describe.skipIf(!process.env.DATABASE_URL)("sign-in provider on Better Auth", () => {
  let h: Awaited<ReturnType<typeof postgresHarness>>;
  let google: Awaited<ReturnType<typeof fakeGoogle>>;
  beforeAll(async () => {
    google = await fakeGoogle(GOOGLE_CLIENT.clientId);
    h = await postgresHarness();
  });
  beforeEach(async () => {
    await emptyIdentityTables(h.db);
    h.logged.length = 0;
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await h.close();
  });
  const nowSeconds = () => Math.floor(Date.now() / 1000);
  const signIns = () => h.db.select().from(identitySchema.signIn);

  async function googleSignIn(c: ReturnType<typeof h.client>, person: Parameters<typeof google.approve>[1]) {
    const start = await c.post("/sign-in/social", { provider: "google", returnTo: "/tuis" });
    if (start.status !== "ok" || !start.url) throw new Error(JSON.stringify(start));
    const back = await c.send((await google.approve(start.url, person)).replace("/api/auth", ""));
    return { url: new URL(start.url), location: new URL(back.headers.get("location") as string), status: back.status };
  }

  describe("email and password (AC-A1, A1a)", () => {
    it("sign-up → verify → signed in, not fresh; then a password sign-in is fresh", async () => {
      const c = h.client(WEB);
      expect(await c.post("/sign-up/email", { name: "Ouer", email: "Ouer@Example.test", password: PASSWORD })).toEqual({ status: "ok", http: 200 });
      expect((await c.principal()).kind).toBe("anonymous");
      expect(await c.post("/sign-in/email", { email: "ouer@example.test", password: PASSWORD })).toMatchObject({ status: "refused", key: "error.auth.email_not_verified" });
      const mail = await h.email("EmailVerificationRequested");
      expect(mail).toMatchObject({ kind: "verifyEmail", recipient: "ouer@example.test", brandId: "slaag", language: "af" });
      expect(mail?.link).toMatch(/^https:\/\/slaag\.test\/verify-email#token=/);
      expect(await c.post("/verify-email", { token: mail?.token })).toMatchObject({ status: "ok" });
      const first = await c.principal();
      expect(first).toMatchObject({ kind: "user", method: "password", signIn: { scope: WEB }, authenticatedAt: new Date(0) });
      const again = h.client(WEB);
      expect(await again.post("/sign-in/email", { email: "ouer@example.test", password: PASSWORD })).toMatchObject({ status: "ok" });
      const p = await again.principal();
      expect(p.kind === "user" && Date.now() - p.authenticatedAt.getTime()).toBeLessThan(10_000);
      expect(p.kind === "user" && first.kind === "user" && p.userId === first.userId).toBe(true);
      expect(await h.events("UserRegistered")).toHaveLength(1);
      for (const row of await signIns()) expect([row.ipAddress, row.userAgent]).toEqual([null, null]);
      expect(h.logged.join()).not.toContain("example.test");
    });

    it("a sign-up on Android verifies on the web page, its own brand's only, and then signs in on Android", async () => {
      const app = h.client(ANDROID);
      await app.post("/sign-up/email", { name: "Ouer", email: "droid@example.test", password: PASSWORD });
      const { token } = (await h.email("EmailVerificationRequested")) ?? {};
      expect(await h.client(OTHER_WEB).post("/verify-email", { token })).toMatchObject({ key: "error.auth.link_not_valid" });
      expect(await h.client(WEB).post("/verify-email", { token })).toMatchObject({ status: "ok" });
      expect(await app.post("/sign-in/email", { email: "droid@example.test", password: PASSWORD })).toMatchObject({ status: "ok" });
      expect(await app.principal()).toMatchObject({ kind: "user", signIn: { scope: ANDROID } });
    });

    it("a second sign-up answers exactly the same; the owner of a proven address gets a notice", async () => {
      const first = await h.client(WEB).post("/sign-up/email", { name: "A", email: "a@example.test", password: PASSWORD });
      const unproven = await h.client(WEB).post("/sign-up/email", { name: "B", email: "a@example.test", password: `${PASSWORD} x` });
      expect(unproven).toEqual(first);
      const mail = await h.email("PasswordResetRequested");
      const c = h.client(WEB);
      const chosen = "nog een goeie wagwoord";
      expect(await c.post("/reset-password", { token: mail?.token, newPassword: chosen })).toMatchObject({ status: "ok" });
      for (const old of [PASSWORD, `${PASSWORD} x`]) expect(await c.post("/sign-in/email", { email: "a@example.test", password: old })).toMatchObject({ http: 401 });
      expect(await c.post("/sign-in/email", { email: "a@example.test", password: chosen })).toMatchObject({ status: "ok" });
      expect(await h.client(WEB).post("/sign-up/email", { name: "C", email: "A@example.test", password: PASSWORD })).toEqual(first);
      expect(await h.email("ExistingSignInNoticeRequested")).toMatchObject({ recipient: "a@example.test", link: null });
    });

    it("unknown address and wrong password look the same; ten wrong ones pause the address from everywhere, the right one never counts", async () => {
      await h.signUp("a@example.test");
      const wrong = (email: string) => h.client(WEB).post("/sign-in/email", { email, password: "verkeerde wagwoord" });
      expect(await wrong("a@example.test")).toEqual(await wrong("niemand@example.test"));
      const right = () => h.client(WEB).post("/sign-in/email", { email: "a@example.test", password: PASSWORD });
      for (let i = 0; i < 8; i++) await wrong("a@example.test");
      expect(await right()).toMatchObject({ status: "ok" });
      await wrong("a@example.test");
      expect(await right()).toMatchObject({ http: 429, key: "error.auth.too_many_attempts" });
    });

    it("refuses common and short passwords and says which", async () => {
      const c = h.client(WEB);
      expect(await c.post("/sign-up/email", { name: "A", email: "a@example.test", password: "Password123!" })).toMatchObject({ http: 422, key: "error.password.too_common" });
      expect(await c.post("/sign-up/email", { name: "A", email: "a@example.test", password: "kort" })).toMatchObject({ http: 422, key: "error.password.too_short" });
    });

    it("build check 5: a reset ends every sign-in everywhere; signing out everywhere too; both reach Identity", async () => {
      const c = await h.signUp("a@example.test");
      const other = h.client(OTHER_WEB);
      await other.post("/sign-in/email", { email: "a@example.test", password: PASSWORD });
      expect((await other.principal()).kind).toBe("user");
      expect(await c.post("/request-password-reset", { email: "a@example.test" })).toEqual({ status: "ok", http: 200 });
      expect(await c.post("/request-password-reset", { email: "niemand@example.test" })).toEqual({ status: "ok", http: 200 });
      const mail = await h.email("PasswordResetRequested");
      const fresh = h.client(WEB);
      expect(await fresh.post("/reset-password", { token: mail?.token, newPassword: "heeltemal nuwe wagwoord" })).toMatchObject({ status: "ok" });
      expect(await fresh.post("/reset-password", { token: mail?.token, newPassword: "heeltemal nuwe wagwoord" })).toMatchObject({ key: "error.auth.link_not_valid" });
      expect([(await c.principal()).kind, (await other.principal()).kind, (await fresh.principal()).kind]).toEqual(["anonymous", "anonymous", "anonymous"]);
      const [user] = await h.db.select().from(identitySchema.users);
      expect(user?.signInsEndedAt).toBeInstanceOf(Date); // what ends hand-overs (I41)

      await fresh.post("/sign-in/email", { email: "a@example.test", password: "heeltemal nuwe wagwoord" });
      await other.post("/sign-in/email", { email: "a@example.test", password: "heeltemal nuwe wagwoord" });
      expect(await fresh.post("/sign-out-everywhere")).toMatchObject({ status: "ok" });
      expect((await other.principal()).kind).toBe("anonymous");
      expect(await fresh.post("/sign-out-everywhere")).toMatchObject({ http: 401 });
    });
  });

  describe("build check 6: links are nowhere in plain text", () => {
    it("not in the outbox, not in the deliveries, not in the verification table, not in the log", async () => {
      const c = h.client(WEB);
      await h.signUp("b@example.test");
      await c.post("/sign-up/email", { name: "A", email: "a@example.test", password: PASSWORD });
      await c.post("/request-password-reset", { email: "b@example.test" });
      const reset = await h.email("PasswordResetRequested");
      const verify = await h.email("EmailVerificationRequested");
      expect(reset?.token && verify?.token).toBeTruthy();
      const stored = await h.pool.query("select row_to_json(t)::text as r from system.outbox t union all select row_to_json(t)::text from identity.pending_email_deliveries t union all select row_to_json(t)::text from identity.verification t");
      const all = stored.rows.map((r) => r.r).join("\n") + h.logged.join("\n");
      for (const secret of [reset?.token, verify?.token, "b@example.test", PASSWORD]) expect(all).not.toContain(secret as string);
    });
  });

  describe("build check 3: scopes (I42, I48)", () => {
    it("each instance stamps its own scope, and a credential works only there, even when copied", async () => {
      await h.signUp("a@example.test");
      const clients = [WEB, OTHER_WEB, ANDROID].map((s) => h.client(s));
      for (const c of clients) expect(await c.post("/sign-in/email", { email: "a@example.test", password: PASSWORD })).toMatchObject({ status: "ok" });
      const [web, other, phone] = clients as [(typeof clients)[0], (typeof clients)[0], (typeof clients)[0]];
      expect((await signIns()).map((s) => [s.scopeApp, s.scopeBrand, s.method]).sort()).toEqual([
        ["android", "slaag", "password"],
        ["web", "ander", "password"],
        ["web", "slaag", "password"],
        ["web", "slaag", "password"],
      ]);
      expect(phone.bearer).toBeTruthy();
      expect(phone.cookies.size).toBe(0);
      expect((await phone.principal()).kind).toBe("user");
      const { authenticate } = h.identity.forResolver;
      const kind = async (headers: Headers, scope: typeof WEB) => (await authenticate({ headers }, scope as never)).principal.kind;
      expect(await kind(web.headers(), OTHER_WEB)).toBe("anonymous");
      expect(await kind(other.headers(), WEB)).toBe("anonymous");
      expect(await kind(phone.headers(), WEB)).toBe("anonymous");
      // The web cookie's value as a bearer token, and the other way round.
      const cookieValue = decodeURIComponent([...web.cookies].find(([k]) => k.includes("session_token"))?.[1] as string);
      expect(await kind(new Headers({ authorization: `Bearer ${cookieValue}` }), ANDROID)).toBe("anonymous");
      const name = [...web.cookies.keys()].find((k) => k.includes("session_token"));
      expect(await kind(new Headers({ cookie: `${name}=${encodeURIComponent(phone.bearer as string)}` }), WEB)).toBe("anonymous");
      // An unsigned token (what the database holds) is no credential.
      const [row] = await h.db.select().from(identitySchema.signIn).where(eq(identitySchema.signIn.scopeApp, "android"));
      expect(await kind(new Headers({ authorization: `Bearer ${row?.token}` }), ANDROID)).toBe("anonymous");
      expect(await phone.post("/sign-out")).toMatchObject({ status: "ok" });
      expect((await phone.principal()).kind).toBe("anonymous");
      expect((await web.principal()).kind).toBe("user");
    });

    it("cookies are Secure, HttpOnly and Lax", async () => {
      await h.signUp("a@example.test");
      const c = h.client(WEB);
      const r = await c.send("/sign-in/email", { method: "POST", headers: { "content-type": "application/json", origin: ORIGINS.slaag }, body: JSON.stringify({ email: "a@example.test", password: PASSWORD }) });
      const cookie = r.headers.getSetCookie().find((x) => x.includes("session_token"));
      expect(cookie).toMatch(/^__Secure-/);
      for (const part of [/HttpOnly/i, /; Secure/i, /SameSite=Lax/i]) expect(cookie).toMatch(part);
      expect(cookie).not.toMatch(/Domain=/i);
      expect(await r.text()).toBe('{"status":"ok"}');
    });
  });

  describe("Google (AC-A1b, A1c)", () => {
    const person = { sub: "g-1", email: "a@example.test" };

    it("creates a proven User, keeps none of Google's tokens and, without auth_time, is never fresh", async () => {
      const c = h.client(WEB);
      const { location } = await googleSignIn(c, person);
      expect(location.href).toBe("https://slaag.test/tuis");
      expect(await c.principal()).toMatchObject({ kind: "user", method: "google", authenticatedAt: new Date(0) });
      const [m] = await h.db.select().from(identitySchema.signInMethod);
      expect(m).toMatchObject({ providerId: "google", accountId: "g-1", accessToken: null, refreshToken: null, idToken: null });
      await googleSignIn(h.client(WEB), person);
      const [after] = await h.db.select().from(identitySchema.signInMethod);
      expect(after).toMatchObject({ accessToken: null, refreshToken: null, idToken: null });
    });

    it("build check 1: with auth_time the sign-in is as old as Google says", async () => {
      const at = nowSeconds() - 120;
      const c = h.client(WEB);
      await googleSignIn(c, { ...person, authTime: at });
      expect(await c.principal()).toMatchObject({ authenticatedAt: new Date(at * 1000) });
    });

    it("on somebody's unproven registration: the stranger's password dies (I24)", async () => {
      await h.client(WEB).post("/sign-up/email", { name: "Aanvaller", email: person.email, password: PASSWORD });
      const theirLink = await h.email("EmailVerificationRequested");
      const c = h.client(WEB);
      await googleSignIn(c, person);
      expect((await c.principal()).kind).toBe("user");
      expect(await h.client(WEB).post("/sign-in/email", { email: person.email, password: PASSWORD })).toMatchObject({ http: 401 });
      expect((await h.db.select().from(identitySchema.signInMethod)).map((m) => m.providerId)).toEqual(["google"]);
      expect(await h.email("EmailVerificationRequested")).toBeNull();
      expect(theirLink).not.toBeNull();
    });

    it("joins a proven password User, and both ways in work", async () => {
      const first = await (await h.signUp(person.email)).principal();
      const c = h.client(WEB);
      await googleSignIn(c, person);
      const second = await c.principal();
      expect(second.kind === "user" && first.kind === "user" && second.userId === first.userId).toBe(true);
      expect(await h.client(WEB).post("/sign-in/email", { email: person.email, password: PASSWORD })).toMatchObject({ status: "ok" });
    });

    it("an email Google hasn't verified gets nowhere, new or existing", async () => {
      const c = h.client(WEB);
      const { location } = await googleSignIn(c, { ...person, emailVerified: false });
      expect(location.searchParams.get("error")).toBe("error.auth.google_email_not_verified");
      expect(await h.db.select().from(identitySchema.signInProfile)).toEqual([]);
      await h.signUp(person.email);
      expect((await googleSignIn(c, { ...person, emailVerified: false })).location.searchParams.get("error")).toBe("error.auth.google_email_not_verified");
      expect((await c.principal()).kind).toBe("anonymous");
    });

    it("a Google User has no password: sign-in refuses as usual, 'forgot' points to Google, sign-up sends a notice", async () => {
      await googleSignIn(h.client(WEB), person);
      const c = h.client(WEB);
      expect(await c.post("/sign-in/email", { email: person.email, password: PASSWORD })).toMatchObject({ http: 401, key: "error.auth.wrong_email_or_password" });
      expect(await c.post("/request-password-reset", { email: person.email })).toEqual({ status: "ok", http: 200 });
      expect(await h.events("PasswordResetRequested")).toEqual([]);
      expect(await h.email("GoogleSignInNoticeRequested")).toMatchObject({ link: null });
      expect(await c.post("/sign-up/email", { name: "X", email: person.email, password: PASSWORD })).toEqual({ status: "ok", http: 200 });
      expect((await h.db.select().from(identitySchema.signInMethod)).map((m) => m.providerId)).toEqual(["google"]);
    });

    it("the Android app sends an ID token; only a good one works", async () => {
      const phone = h.client(ANDROID);
      const good = await google.idToken(person, { nonce: "n1" });
      expect(await phone.post("/sign-in/social", { provider: "google", idToken: `${good.slice(0, -4)}AAAA`, nonce: "n1" })).toMatchObject({ status: "refused" });
      expect(await phone.post("/sign-in/social", { provider: "google", idToken: good, nonce: "n2" })).toMatchObject({ status: "refused" });
      expect(await phone.post("/sign-in/social", { provider: "google", idToken: await google.idToken(person, { aud: "another-app" }), nonce: "n1" })).toMatchObject({ status: "refused" });
      expect(await phone.post("/sign-in/social", { provider: "google", idToken: good, nonce: "n1" })).toMatchObject({ status: "ok", token: expect.any(String) });
      expect(await phone.principal()).toMatchObject({ kind: "user", method: "google", signIn: { scope: ANDROID } });
    });

    it("the way back must be this site", async () => {
      const c = h.client(WEB);
      for (const returnTo of ["https://evil.test/", "//evil.test", "\\\\evil.test"]) {
        const start = await c.post("/sign-in/social", { provider: "google", returnTo });
        if (start.status !== "ok") throw new Error();
        const back = await c.send((await google.approve(start.url as string, person)).replace("/api/auth", ""));
        expect(new URL(back.headers.get("location") as string).origin).toBe(ORIGINS.slaag);
      }
    });
  });

  describe("re-authentication with Google (I49)", () => {
    const person = { sub: "g-1", email: "a@example.test" };
    async function start() {
      const c = h.client(WEB);
      await googleSignIn(c, person);
      const { parent } = await h.onboard(c);
      const begin = async () => {
        const r = await h.identity.forLearnerApp.startGoogleReauthentication({ actor: parent, headers: c.headers(), returnTo: "/instellings" });
        c.keep(r.responseCookies);
        return r.url;
      };
      const finish = async (url: string, who: Parameters<typeof google.approve>[1], browser = c) => {
        const back = await browser.send((await google.approve(url, who)).replace("/api/auth", ""));
        return new URL(back.headers.get("location") as string);
      };
      const authenticatedAt = async () => {
        const p = await c.principal();
        return p.kind === "user" ? p.authenticatedAt.getTime() : null;
      };
      return { c, begin, finish, authenticatedAt };
    }

    it("asks Google to ask again, and a recent answer makes this sign-in fresh", async () => {
      const { begin, finish, authenticatedAt } = await start();
      const url = await begin();
      const q = new URL(url).searchParams;
      expect([q.get("prompt"), q.get("max_age"), q.get("claims")]).toEqual(["login", "0", '{"id_token":{"auth_time":{"essential":true}}}']);
      expect(await authenticatedAt()).toBe(0);
      const at = nowSeconds();
      expect((await finish(url, { ...person, authTime: at })).href).toBe("https://slaag.test/instellings");
      expect(Date.now() - ((await authenticatedAt()) as number)).toBeLessThan(10_000);
      expect(await signIns()).toHaveLength(1);
      expect(await h.db.select().from(identitySchema.signInMethod)).toHaveLength(1);
    });

    it.each([
      ["says nothing about when", {}],
      ["asked an hour ago", { authTime: Math.floor(Date.now() / 1000) - 3600 }],
      ["names another Google account", { sub: "g-2", authTime: Math.floor(Date.now() / 1000) }],
      ["names another account and address", { sub: "g-2", email: "b@example.test", authTime: Math.floor(Date.now() / 1000) }],
    ])("is refused when Google %s", async (_what, over) => {
      const { begin, finish, authenticatedAt } = await start();
      const location = await finish(await begin(), { ...person, ...over });
      expect(location.searchParams.get("error")).toBe("error.auth.reauthentication_failed");
      expect(await authenticatedAt()).toBe(0);
      expect(await h.db.select().from(identitySchema.signInMethod)).toHaveLength(1);
    });

    it("can't be finished in another browser or started over HTTP", async () => {
      const { c, begin, finish, authenticatedAt } = await start();
      await finish(await begin(), { ...person, authTime: nowSeconds() }, h.client(WEB));
      expect(await authenticatedAt()).toBe(0);
      expect((await c.send("/link-social", { method: "POST", headers: { "content-type": "application/json", origin: ORIGINS.slaag }, body: "{}" })).status).toBe(404);
    });
  });

  describe("the front door", () => {
    it("serves only the listed endpoints, only from its own pages, only JSON", async () => {
      const c = await h.signUp("a@example.test");
      const json = { "content-type": "application/json", origin: ORIGINS.slaag };
      for (const path of ["/get-session", "/list-sessions", "/update-user", "/update-session", "/change-email", "/change-password", "/delete-user", "/unlink-account", "/get-access-token", "/list-accounts", "/revoke-sessions", "/ok", "/error", "/sign-in/email/", "/../auth/get-session"]) {
        for (const method of ["GET", "POST"]) expect((await c.send(path, { method, headers: json, ...(method === "POST" ? { body: "{}" } : {}) })).status).toBe(404);
      }
      expect((await c.send("/verify-email?token=x")).status).toBe(405); // a mail scanner's GET proves nothing
      const post = (headers: Record<string, string>) => c.send("/sign-out-everywhere", { method: "POST", headers, body: "{}" });
      expect((await post({ ...json, origin: "https://evil.test" })).status).toBe(403);
      expect((await post({ "content-type": "application/json" })).status).toBe(403);
      expect((await post({ ...json, "content-type": "text/plain" })).status).toBe(400);
      expect((await c.principal()).kind).toBe("user");
    });

    it("build check 4: the library's limit counts per address, across servers, and never stores the address", async () => {
      const keys = { ...(await import("../../../test-support/postgres-harness.js")).newKeys() };
      const [one, two] = await Promise.all([postgresHarness({ keys }), postgresHarness({ keys })]);
      try {
        const ip = "198.51.100.77";
        const answers: number[] = [];
        for (let i = 0; i < 22; i++) answers.push((await (i % 2 ? one : two).client(WEB, ip).post("/sign-in/email", { email: `x${i}@example.test`, password: "verkeerde wagwoord" })).http);
        expect(answers.slice(0, 20).every((s) => s === 401)).toBe(true);
        expect(answers.slice(20)).toEqual([429, 429]);
        expect((await one.client(WEB, "198.51.100.78").post("/sign-in/email", { email: "y@example.test", password: "verkeerde wagwoord" })).http).toBe(401);
        const rows = await h.db.select().from(identitySchema.rateLimit);
        expect(JSON.stringify(rows)).not.toContain("198.51.100");
      } finally {
        await Promise.all([one.close(), two.close()]);
      }
    });
  });

  describe("the back office (I43)", () => {
    const boot = () => h.identity.forWorker.bootstrapFirstAdministrator({ actor: SYSTEM("test"), email: "baas@example.test", language: "af" });
    it("bootstrap link → password → in; anyone else is refused, also with a good password", async () => {
      const { setPasswordLink } = await boot();
      expect(setPasswordLink).toMatch(/^https:\/\/office\.test\/set-password#token=/);
      const token = decodeURIComponent(new URL(setPasswordLink as string).hash.replace("#token=", ""));
      const c = h.client(OFFICE);
      expect(await c.post("/reset-password", { token, newPassword: PASSWORD })).toMatchObject({ status: "ok" });
      expect(await c.post("/sign-in/email", { email: "baas@example.test", password: PASSWORD })).toMatchObject({ status: "ok" });
      const { principal } = await h.identity.forBackOfficeResolver.authenticate(c.headers());
      expect(principal.kind).toBe("user");
      await expect(boot()).rejects.toThrow("error.staff.administrator_exists");

      await h.signUp("ouer@example.test");
      expect(await h.client(OFFICE).post("/sign-in/email", { email: "ouer@example.test", password: PASSWORD })).toMatchObject({ http: 403, key: "error.auth.no_back_office_access" });
      expect((await signIns()).filter((s) => s.scopeApp === "backOffice")).toHaveLength(1);
      expect((await h.client(OFFICE).send("/sign-up/email", { method: "POST" })).status).toBe(404);
    });

    it("Google lets invited staff in and creates nobody", async () => {
      await boot();
      const c = h.client(OFFICE);
      expect((await googleSignIn(c, { sub: "g-9", email: "vreemdeling@example.test" })).location.searchParams.get("error")).toBe("error.auth.no_back_office_access");
      expect(await h.db.select().from(identitySchema.signInProfile)).toHaveLength(1);
      await googleSignIn(c, { sub: "g-1", email: "baas@example.test" });
      expect((await h.identity.forBackOfficeResolver.authenticate(c.headers())).principal.kind).toBe("user");
    });
  });

  it("purging removes what has expired and nothing else", async () => {
    const c = await h.signUp("a@example.test");
    await h.client(WEB).post("/sign-in/email", { email: "a@example.test", password: PASSWORD });
    const [one] = await signIns();
    await h.db.update(identitySchema.signIn).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(identitySchema.signIn.id, one?.id as string));
    await h.identity.forWorker.purgeExpiredSecrets({ actor: SYSTEM("test") });
    expect(await signIns()).toHaveLength(1);
    expect((await c.principal()).kind).toBe("anonymous");
  });
});
