import { randomBytes } from "node:crypto";
import { systemSchema } from "@slaag/db";
import { drizzle, sql } from "@slaag/db/orm";
import { Pool } from "pg";
import type { Db } from "../../shared/adapters/drizzle/types.js";
import type { ParentActor } from "../../shared/kernel/actor.js";
import { createIdentityAdapters } from "../adapters/create-identity-adapters.js";
import { FakeAccounts } from "../adapters/outbound/fakes/index.js";
import type { SignInAnswer } from "../adapters/outbound/sign-in-provider/provider-handler.js";
import { createIdentityApplication } from "../application/identity-application.js";
import type { ProviderHooks } from "../application/provider-hooks.js";
import type { SignInScope } from "../domain/contract/principal.js";
import { signingKey } from "./signing-keys.js";

export const GOOGLE_CLIENT = { clientId: "client.apps.googleusercontent.test", clientSecret: "secret" };
export const ORIGINS = { slaag: "https://slaag.test", ander: "https://ander.test", backOffice: "https://office.test" };
export const WEB: Exclude<SignInScope, { app: "backOffice" }> = { app: "web", brand: "slaag" };
export const ANDROID: Exclude<SignInScope, { app: "backOffice" }> = { app: "android", brand: "slaag" };
export const OTHER_WEB: Exclude<SignInScope, { app: "backOffice" }> = { app: "web", brand: "ander" };
export const OFFICE: SignInScope = { app: "backOffice" };
const BASE = { web: "/api/auth", android: "/api/mobile/v1/auth", backOffice: "/api/auth" };

export const PASSWORD = "vier groen kameelperde";

/**
 * Identity with every real adapter on PostgreSQL (DATABASE_URL, migrated). Only Account and Billing
 * are stand-ins. `hooks` lets a test break one of the sign-in provider's hooks. Two harnesses with
 * the same `keys` act as two servers of one deployment.
 */
export async function postgresHarness(options: { hooks?: (hooks: ProviderHooks) => ProviderHooks; keys?: ReturnType<typeof newKeys>; accounts?: FakeAccounts } = {}) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL as string, max: 12 });
  const db = drizzle(pool) as unknown as Db;
  const accounts = options.accounts ?? new FakeAccounts();
  const logged: string[] = [];
  const adapters = await createIdentityAdapters({
    db,
    secrets: options.keys ?? newKeys(),
    sites: {
      brands: new Map([
        ["slaag", { origin: ORIGINS.slaag, google: GOOGLE_CLIENT }],
        ["ander", { origin: ORIGINS.ander, google: GOOGLE_CLIENT }],
      ]),
      backOffice: { origin: ORIGINS.backOffice, google: GOOGLE_CLIENT },
    },
    account: accounts,
    billing: accounts,
    log: (m) => logged.push(m),
  });
  const identity = createIdentityApplication(adapters);
  const hooks = options.hooks?.(identity.providerHooks) ?? identity.providerHooks;
  const originOf = (s: SignInScope) => (s.app === "backOffice" ? ORIGINS.backOffice : s.brand === "ander" ? ORIGINS.ander : ORIGINS.slaag);

  /** One browser (keeps cookies) or Android app (keeps its bearer token), at one network address. */
  function client(scope: SignInScope, ip = `203.0.113.${1 + Math.floor(Math.random() * 250)}`) {
    const cookies = new Map<string, string>();
    let bearer: string | undefined;
    const origin = originOf(scope);
    const handler = adapters.signInHandlerFor(scope, hooks);
    const headers = () => new Headers({ ...(cookies.size ? { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) });
    const keep = (setCookies: readonly string[]) => {
      for (const c of setCookies) {
        const [pair = ""] = c.split(";");
        const at = pair.indexOf("=");
        if (pair.slice(at + 1) === "" || /max-age=0/i.test(c)) cookies.delete(pair.slice(0, at));
        else cookies.set(pair.slice(0, at), pair.slice(at + 1));
      }
    };
    const send = async (path: string, init: RequestInit = {}) => {
      const h = headers();
      for (const [k, v] of new Headers(init.headers)) h.set(k, v);
      const response = await handler(new Request(`${origin}${BASE[scope.app]}${path}`, { ...init, headers: h }), { ipAddress: ip, language: "af" });
      keep(response.headers.getSetCookie());
      return response;
    };
    return {
      origin,
      headers,
      keep,
      send,
      cookies,
      get bearer() {
        return bearer;
      },
      async post(path: string, body: Record<string, unknown> = {}): Promise<SignInAnswer & { http: number }> {
        const r = await send(path, { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) });
        const a = (await r.json()) as SignInAnswer;
        if (a.status === "ok" && a.token) bearer = a.token;
        return { ...a, http: r.status };
      },
      principal: async () => (await identity.forResolver.authenticate({ headers: headers() }, scope as Exclude<SignInScope, { app: "backOffice" }>)).principal,
    };
  }

  async function events<T = Record<string, unknown>>(type: string): Promise<T[]> {
    const rows = await db.select().from(systemSchema.outbox).orderBy(systemSchema.outbox.id);
    return rows.filter((r) => r.type === type).map((r) => r.payload as T);
  }

  /** Opens the newest waiting email of a kind, as Notifications would. */
  async function email(type: "EmailVerificationRequested" | "PasswordResetRequested" | "ExistingSignInNoticeRequested" | "GoogleSignInNoticeRequested" | "StaffInvited") {
    const { deliveryId } = (await events<{ deliveryId: string }>(type)).at(-1) ?? { deliveryId: "none" };
    const taken = await identity.forNotifications.takeDelivery(deliveryId);
    return taken.send ? { ...taken, token: taken.link ? decodeURIComponent(new URL(taken.link).hash.replace("#token=", "")) : null } : null;
  }

  async function signUp(address: string, scope: SignInScope = WEB) {
    const c = client(scope);
    const up = await c.post("/sign-up/email", { name: "Ouer", email: address, password: PASSWORD });
    if (up.status !== "ok") throw new Error(up.key);
    const mail = await email("EmailVerificationRequested");
    const browser = scope.app === "web" ? c : client({ app: "web", brand: (scope as { brand: string }).brand });
    const verified = await browser.post("/verify-email", { token: mail?.token });
    if (verified.status !== "ok") throw new Error(verified.key);
    return browser;
  }

  /** What Account's onboarding would do: this User is a parent with one new child. */
  async function onboard(c: ReturnType<typeof client>, scope: Exclude<SignInScope, { app: "backOffice" }> = WEB) {
    const brand = scope.brand;
    const { principal } = await identity.forResolver.authenticate({ headers: c.headers() }, scope);
    if (principal.kind !== "user") throw new Error(`not signed in: ${principal.kind}`);
    const accountId = `acc_${principal.userId}`;
    accounts.addParent(principal.userId, accountId, new Date(Date.now() - 1000));
    const child = await identity.forAccount.createChildUser();
    accounts.addChild(child, accountId, brand);
    const parent: ParentActor = { kind: "parent", userId: principal.userId, accountId, brandId: brand, owner: true, signInId: principal.signIn.signInId, authenticatedAt: principal.authenticatedAt, method: principal.method, app: scope.app, children: [child] };
    return { parent, child, accountId };
  }

  return { db, pool, adapters, identity, accounts, client, events, email, signUp, onboard, logged, close: () => pool.end() };
}

export const newKeys = () => ({ hashKey: randomBytes(32), sealKey: randomBytes(32), signInSecret: randomBytes(32).toString("base64"), signingKeys: [signingKey("k1", { state: "current", since: new Date() })] });

/** Empties Identity's tables, the outbox and the counters (the target database is a test database). */
export async function emptyIdentityTables(db: Db): Promise<void> {
  await db.execute(sql`do $$ declare t text; begin
    for t in select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'identity' loop execute 'truncate ' || t || ' cascade'; end loop;
    truncate system.outbox, system.usage_limits, system.usage_limit_refunds;
  end $$`);
}
