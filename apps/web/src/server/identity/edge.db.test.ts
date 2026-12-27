import { createHash, createSign, generateKeyPairSync, type KeyObject } from "node:crypto";
import { MOBILE_IDENTITY_BASE, type MobileIdentityOperation, mobileIdentityOperations, REPLACED_HAND_OVER_HEADER } from "@slaag/contracts/identity";
import { FakeAccounts } from "@slaag/core/identity/testing";
import type { UserId } from "@slaag/core/shared";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { encodePayload } from "../../client/child-mode/device-signing.js";
import { ORIGIN, testEnv } from "../../test-support/env.js";
import { compose, type WebDeps } from "../composition.js";
import { toRefusal } from "../errors.js";
import { resolveRequest } from "../request-context.js";
import { handleMobileIdentity } from "./mobile.js";
import type { RequestOf } from "./operations.js";
import { handleSignIn } from "./sign-in-mount.js";
import { runOnWeb } from "./web.js";

/**
 * The web app's edge on the real composition and PostgreSQL: the same cases through the browser's
 * cookie routes and Android's bearer routes. Account and Billing are stand-ins.
 */
const PASSWORD = "vier groen kameelperde";

describe.skipIf(!process.env.DATABASE_URL)("Identity at the edge", () => {
  let deps: WebDeps;
  let accounts: FakeAccounts;
  let families: Map<string, { accountId: string; children: UserId[] }>;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  beforeAll(async () => {
    deps = await compose(testEnv(), {
      billing: { accessOf: (id) => accounts.accessOf(id) },
      accounts: {
        membershipOf: async (userId) => {
          const f = families.get(userId);
          return f ? { ...f, owner: true } : null;
        },
        accountOfChild: (childId, brandId) => accounts.accountOfChild(childId, brandId),
        parentSince: (userId, accountId) => accounts.parentSince(userId, accountId),
      },
    });
  });
  beforeEach(async () => {
    const tables = await pool.query("select string_agg(format('%I.%I', schemaname, tablename), ', ') as t from pg_tables where schemaname = 'identity'");
    await pool.query(`truncate ${tables.rows[0].t}, system.outbox, system.usage_limits, system.usage_limit_refunds cascade`);
    accounts = new FakeAccounts();
    families = new Map();
  });
  afterAll(() => pool.end());

  /** A browser with a cookie jar, or an Android app that keeps its tokens itself. */
  function device(app: "web" | "android", origin = ORIGIN) {
    const jar = new Map<string, string>();
    const keep = (cookies: readonly string[]) => {
      for (const c of cookies) {
        const [pair = ""] = c.split(";");
        const [name, value] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
        const expires = /expires=([^;]+)/i.exec(c)?.[1];
        if (value === "" || /max-age=0/i.test(c) || (expires && new Date(expires) <= new Date())) jar.delete(name);
        else jar.set(name, value);
      }
    };
    const headers = (over: Record<string, string> = {}) => ({
      host: new URL(origin).host,
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.5",
      ...(app === "web" ? { origin } : {}),
      ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
      ...over,
    });
    return {
      jar,
      headers,
      parentToken: undefined as string | undefined,
      async auth(path: string, body: unknown, over: Record<string, string> = {}) {
        const r = await handleSignIn(deps, new Request(`${origin}${app === "web" ? "/api/auth" : "/api/mobile/v1/auth"}${path}`, { method: "POST", headers: headers(over), body: JSON.stringify(body) }), app);
        keep(r.headers.getSetCookie());
        const a = (await r.json()) as { status: string; key?: string; token?: string };
        if (a.token) this.parentToken = a.token;
        return { ...a, http: r.status };
      },
      // biome-ignore lint: each operation has its own answer
      async op<N extends MobileIdentityOperation>(name: N, input: RequestOf<N>, bearer?: string, over: Record<string, string> = {}): Promise<any> {
        if (app === "web") {
          try {
            const { body, cookies } = await runOnWeb(deps, new Request(`${origin}/_serverFn/x`, { method: "POST", headers: headers(over) }), name, input);
            keep(cookies);
            return body;
          } catch (err) {
            const refusal = toRefusal(err);
            keep(refusal.cookies);
            return { error: refusal.key, http: refusal.status };
          }
        }
        const token = bearer ?? (mobileIdentityOperations[name].credential === "parent" ? this.parentToken : undefined);
        const r = await handleMobileIdentity(
          deps,
          new Request(`${origin}${MOBILE_IDENTITY_BASE}/${name}`, { method: "POST", headers: headers({ ...(token ? { authorization: `Bearer ${token}` } : {}), ...over }), body: JSON.stringify(input) }),
        );
        const body = (await r.json()) as { error?: { key: string } };
        return body.error ? { error: body.error.key, http: r.status } : body;
      },
      who: async (bearer?: string) => (await resolveRequest(deps, new Request(`${origin}/x`, { headers: headers(bearer ? { authorization: `Bearer ${bearer}` } : {}) }), app)).who,
    };
  }

  async function signUp(email: string) {
    const browser = device("web");
    await browser.auth("/sign-up/email", { name: "Ouer", email, password: PASSWORD });
    const { rows } = await pool.query("select payload->>'deliveryId' as id from system.outbox where type = 'EmailVerificationRequested' order by id desc limit 1");
    const mail = await deps.identity.forNotifications.takeDelivery(rows[0].id);
    if (!mail.send) throw new Error("no mail");
    await browser.auth("/verify-email", { token: decodeURIComponent(new URL(mail.link as string).hash.replace("#token=", "")) });
    const who = await browser.who();
    if (who.kind !== "actor" || who.actor.kind !== "noMembership") throw new Error(JSON.stringify(who));
    const children = [await deps.identity.forAccount.createChildUser(), await deps.identity.forAccount.createChildUser()];
    const accountId = `acc_${email}`;
    accounts.addParent(who.actor.userId, accountId, new Date(Date.now() - 1000));
    for (const c of children) accounts.addChild(c, accountId, "slaag");
    families.set(who.actor.userId, { accountId, children });
    return { browser, email, accountId, children, child: children[0] as string };
  }

  class Keys {
    readonly deviceKey: string;
    private readonly key: KeyObject;
    constructor(readonly installationId = crypto.randomUUID()) {
      const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
      this.key = privateKey;
      this.deviceKey = publicKey.export({ type: "spki", format: "der" }).toString("base64url");
    }
    sign(challenge: string, linkId: string) {
      return createSign("sha256").update(encodePayload({ version: 1, challenge, linkId, brand: "slaag" })!).sign({ key: this.key, dsaEncoding: "der" }).toString("base64url");
    }
  }

  describe.each(["web", "android"] as const)("the same contract from %s", (app) => {
    async function parentOn(f: Awaited<ReturnType<typeof signUp>>) {
      const d = device(app);
      expect((await d.auth("/sign-in/email", { email: f.email, password: PASSWORD })).status).toBe("ok");
      return d;
    }

    it("link a child, sign in in the background, list, unlink; answers fit the contract", async () => {
      const f = await signUp("a@example.test");
      const parent = await parentOn(f);
      const issued = await parent.op("issue-link-code", { childId: f.child });
      expect(mobileIdentityOperations["issue-link-code"].response.parse(issued).deepLink).toBe(`${ORIGIN}/link#${issued.code}`);
      const phone = device(app);
      const keys = new Keys();
      const linked = await phone.op("redeem-link-code", { code: issued.code, label: "Tablet", installationId: keys.installationId, deviceKey: keys.deviceKey });
      mobileIdentityOperations["redeem-link-code"].response.parse(linked);
      expect(linked).toMatchObject({ outcome: "linked", childId: f.child });
      expect("accessToken" in linked).toBe(app === "android"); // in a browser no script ever sees it
      expect(await phone.who(linked.accessToken)).toMatchObject({ kind: "actor", access: "active", actor: { kind: "child", userId: f.child, accountId: f.accountId } });

      const signIn = async () => {
        const c = await phone.op("sign-in-challenge", { linkId: linked.linkId });
        return phone.op("device-sign-in", { linkId: linked.linkId, challenge: c.challenge, payloadVersion: c.payloadVersion, signature: keys.sign(c.challenge, linked.linkId) });
      };
      expect(mobileIdentityOperations["device-sign-in"].response.parse(await signIn())).toMatchObject({ outcome: "signedIn" });
      const { devices } = await parent.op("linked-devices", {});
      expect(devices).toMatchObject([{ linkId: linked.linkId, label: "Tablet", platform: app }]);
      expect(await parent.op("unlink-device", { linkId: linked.linkId })).toEqual({ outcome: "unlinked" });
      expect(await signIn()).toEqual({ outcome: "notLinked", localDataAction: "clearChildData" });
      if (app === "web") expect(phone.jar.size).toBe(0);
      expect(await phone.op("redeem-link-code", { code: issued.code, label: "X", installationId: crypto.randomUUID(), deviceKey: new Keys().deviceKey })).toEqual({ outcome: "codeNotValid", localDataAction: "preserve" });
    });

    it("child mode: hand over, pick, switch, suspended, and back to the parent", async () => {
      const f = await signUp("a@example.test");
      const d = await parentOn(f);
      const handed = await d.op("hand-over", {});
      expect(handed).toMatchObject({ outcome: "handedOver", parentSignInEnded: app === "web" });
      if (app === "web") {
        expect([...d.jar.keys()]).toEqual(["__Host-slaag-hand-over"]);
        expect(await d.who()).toMatchObject({ kind: "profilePicker", children: f.children });
        expect(await d.op("linked-devices", {})).toEqual({ error: "error.auth.not_signed_in", http: 401 });
      }
      let token = handed.handOverToken as string | undefined;
      for (const childId of f.children) {
        const r = await d.op("renew-hand-over", { childId }, token);
        token = r.handOverToken;
        expect(await d.who(r.accessToken)).toMatchObject({ kind: "actor", actor: { kind: "child", userId: childId } });
        // A child reaches nothing of the parent's.
        expect(await d.op("issue-link-code", { childId }, r.accessToken)).toMatchObject({ http: 403, error: "error.auth.parent_only" });
      }
      accounts.suspended.add(f.accountId);
      const s = await d.op("renew-hand-over", { childId: f.child }, token);
      expect(s).toMatchObject({ outcome: "suspended", localDataAction: "clearQuestionsAfterSync" });
      token = s.handOverToken;
      expect(await d.who(s.accessToken)).toMatchObject({ access: "suspended" });
      accounts.suspended.clear();

      accounts.unreachable = true;
      expect(await d.op("renew-hand-over", { childId: f.child }, token)).toEqual({ outcome: "unavailable", localDataAction: "preserve" });
      accounts.unreachable = false;

      await d.auth("/sign-in/email", { email: f.email, password: PASSWORD }, token ? { [REPLACED_HAND_OVER_HEADER]: token } : {});
      expect(await d.who(d.parentToken)).toMatchObject({ kind: "actor", actor: { kind: "parent", app } });
      if (app === "web") expect([...d.jar.keys()].some((k) => k.includes("slaag-child") || k.includes("hand-over"))).toBe(false);
      expect(await d.op("renew-hand-over", { childId: f.child }, token)).toEqual({ outcome: "notLinked", localDataAction: "clearChildData" });
    });

    it("re-authentication and refusals", async () => {
      const f = await signUp("a@example.test");
      const d = await parentOn(f);
      expect(await d.op("reauthenticate", { password: "verkeerd" })).toEqual({ outcome: "notConfirmed" });
      expect(await d.op("reauthenticate", { password: PASSWORD })).toEqual({ outcome: "confirmed" });
      expect(await d.op("issue-link-code", { childId: "user_other" })).toMatchObject({ http: 403, error: "error.auth.not_your_child" });
      expect(await d.op("issue-link-code", {} as never)).toMatchObject({ http: 400 });
      expect(await device(app).op("issue-link-code", { childId: f.child })).toMatchObject({ http: 401 });
      expect(await d.op("renew-hand-over", { childId: f.child }, "nonsense")).toMatchObject({ outcome: "notLinked" });
    });
  });

  it("a cross-site change with the parent's cookie is refused; Android needs no Origin and its cookies count for nothing (I53)", async () => {
    const f = await signUp("a@example.test");
    for (const origin of ["https://evil.test", "https://ander.test", "null"]) expect(await f.browser.op("hand-over", {}, undefined, { origin })).toMatchObject({ http: 403 });
    expect((await f.browser.who()).kind).toBe("actor");
    const phone = device("android");
    expect(await phone.op("linked-devices", {}, undefined, { cookie: f.browser.headers().cookie as string })).toMatchObject({ http: 401 });
  });

  it("a browser with a parent's and a child's credentials is refused once, then works again", async () => {
    const f = await signUp("a@example.test");
    f.browser.jar.set("__Host-slaag-child", "x.y.z");
    expect(await f.browser.op("linked-devices", {})).toEqual({ error: "error.auth.mixed_credentials", http: 403 });
    expect(await f.browser.op("linked-devices", {})).toEqual({ devices: [] });
  });

  it("a child linking in the parent's own browser signs the parent out there", async () => {
    const f = await signUp("a@example.test");
    const { code } = await f.browser.op("issue-link-code", { childId: f.child });
    const keys = new Keys();
    expect(await f.browser.op("redeem-link-code", { code, label: "Skootrekenaar", installationId: keys.installationId, deviceKey: keys.deviceKey })).toMatchObject({ outcome: "linked" });
    expect([...f.browser.jar.keys()]).toEqual(["__Host-slaag-child"]);
    expect(await f.browser.who()).toMatchObject({ actor: { kind: "child" } });
    expect((await pool.query("select 1 from identity.sign_in")).rowCount).toBe(0);
  });

  it("one child leaving the account doesn't end child mode, or the sibling's turn, in a shared browser (I55, I64)", async () => {
    const f = await signUp("a@example.test");
    const [a, b] = f.children as [UserId, UserId];
    await f.browser.op("hand-over", {});
    await f.browser.op("renew-hand-over", { childId: b });
    accounts.removeChild(a, "slaag");
    // Another tab renews for the child who left, while the sibling is busy.
    expect(await f.browser.op("renew-hand-over", { childId: a })).toEqual({ outcome: "notLinked", localDataAction: "clearChildData" });
    expect(await f.browser.who()).toMatchObject({ kind: "actor", actor: { kind: "child", userId: b } });
    expect(await f.browser.op("renew-hand-over", { childId: b })).toMatchObject({ outcome: "renewed" });
    // Child mode itself over: now everything of it goes.
    accounts.removeParent([...families.keys()][0] as UserId, f.accountId);
    expect(await f.browser.op("renew-hand-over", { childId: b })).toMatchObject({ outcome: "notLinked" });
    expect(f.browser.jar.size).toBe(0);
  });

  it("the turn of the child who left does end", async () => {
    const f = await signUp("a@example.test");
    await f.browser.op("hand-over", {});
    await f.browser.op("renew-hand-over", { childId: f.child });
    accounts.removeChild(f.child as UserId, "slaag");
    await f.browser.op("renew-hand-over", { childId: f.child });
    expect([...f.browser.jar.keys()]).toEqual(["__Host-slaag-hand-over"]);
  });

  it("a refused link leaves the cookie of the linked sibling who is busy (I64)", async () => {
    const f = await signUp("a@example.test");
    const parent = device("android");
    await parent.auth("/sign-in/email", { email: f.email, password: PASSWORD });
    const shared = device("web");
    const links = [];
    for (const childId of f.children) {
      const keys = new Keys();
      const { code } = await parent.op("issue-link-code", { childId });
      links.push({ keys, ...(await shared.op("redeem-link-code", { code, label: "x", installationId: keys.installationId, deviceKey: keys.deviceKey })) });
    }
    const [first, second] = links as [(typeof links)[0], (typeof links)[0]];
    const signIn = async (l: typeof first) => {
      const c = await shared.op("sign-in-challenge", { linkId: l.linkId });
      return shared.op("device-sign-in", { linkId: l.linkId, challenge: c.challenge, payloadVersion: c.payloadVersion, signature: l.keys.sign(c.challenge, l.linkId) });
    };
    await parent.op("unlink-device", { linkId: first.linkId });
    expect((await signIn(first)).outcome).toBe("notLinked");
    expect(await shared.who()).toMatchObject({ kind: "actor", actor: { kind: "child", userId: second.childId } });
    await parent.op("unlink-device", { linkId: second.linkId });
    expect((await signIn(second)).outcome).toBe("notLinked");
    expect(shared.jar.size).toBe(0);
  });

  it("another brand's site knows none of it", async () => {
    const f = await signUp("a@example.test");
    const other = device("web", "https://ander.test");
    for (const [k, v] of f.browser.jar) other.jar.set(k, v);
    expect(await other.who()).toEqual({ kind: "anonymous" });
    const response = await handleMobileIdentity(deps, new Request("https://unknown.test/api/mobile/v1/identity/linked-devices", { method: "POST", body: "{}" }));
    expect(response.status).toBe(404);
  });

  it("no token is stored readable", async () => {
    const f = await signUp("a@example.test");
    const { code } = await f.browser.op("issue-link-code", { childId: f.child });
    const plain = createHash("sha256").update(code.replace("-", "")).digest("hex");
    const { rows } = await pool.query("select row_to_json(c)::text as c from identity.device_link_codes c");
    for (const secret of [code, code.replace("-", ""), plain]) expect(rows[0].c).not.toContain(secret);
  });
});
