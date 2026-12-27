import {
  type BillingAccess,
  createIdentityAdapters,
  createIdentityApplication,
  type IdentityApplication,
  type IdentitySites,
  readIdentitySecrets,
  readIdentitySites,
  type SignInHandler,
} from "@slaag/core/identity/server";
import type { SignInScope } from "@slaag/core/identity";
import { createNotificationsAdapters, createNotificationsApplication, type NotificationsApplication, readNotificationsSecrets } from "@slaag/core/notifications/server";
import type { Db } from "@slaag/core/shared/adapters";
import { drizzle } from "@slaag/db/orm";
import { Pool } from "pg";
import { type AccountDirectory, accountNotBuilt, billingNotBuilt } from "./account-directory.js";

/** The web app's composition root (server-only). One set of adapters per server process. */
export interface WebDeps {
  identity: IdentityApplication;
  sites: IdentitySites;
  /** The sign-in routes' handler for one brand and app. */
  signIn(scope: SignInScope): SignInHandler;
  accounts: AccountDirectory;
  billing: BillingAccess;
  /** Only what this app may do: it never sends. */
  notifications: Pick<NotificationsApplication, "forParentScreens" | "forDevices" | "forEmailLinks">;
  /** Proxies in front of this server that append to X-Forwarded-For (TRUSTED_PROXY_HOPS). */
  trustedProxyHops: number;
}

let deps: Promise<WebDeps> | undefined;

/** A failed start is not kept: the next request tries again. */
export function getDeps(env: NodeJS.ProcessEnv = process.env): Promise<WebDeps> {
  deps ??= compose(env).catch((err) => {
    deps = undefined;
    throw err;
  });
  return deps;
}

/** Account's and Billing's read sides come first: they need only the database, and Identity needs them. */
export async function compose(env: NodeJS.ProcessEnv, reads: { accounts: AccountDirectory; billing: BillingAccess } = { accounts: accountNotBuilt, billing: billingNotBuilt }): Promise<WebDeps> {
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  // Read first: a wrong setting stops the start before anything connects.
  const secrets = readIdentitySecrets(env);
  const sites = readIdentitySites(env);
  const notificationsSecrets = readNotificationsSecrets(env);
  const db = drizzle(new Pool({ connectionString: url, max: Number(env.DB_POOL_SIZE ?? 10) })) as unknown as Db;
  const adapters = await createIdentityAdapters({ db, secrets, sites, account: reads.accounts, billing: reads.billing });
  const identity = createIdentityApplication(adapters);
  const { forParentScreens, forDevices, forEmailLinks } = createNotificationsApplication(await createNotificationsAdapters({ db, secrets: notificationsSecrets, identity: identity.forNotifications }));
  return {
    identity,
    notifications: { forParentScreens, forDevices, forEmailLinks },
    sites,
    signIn: handlersFor((scope) => adapters.signInHandlerFor(scope, identity.providerHooks)),
    ...reads,
    trustedProxyHops: Number(env.TRUSTED_PROXY_HOPS ?? 1),
  };
}

function handlersFor(make: (scope: SignInScope) => SignInHandler): (scope: SignInScope) => SignInHandler {
  const made = new Map<string, SignInHandler>();
  return (scope) => {
    const key = JSON.stringify(scope);
    const handler = made.get(key) ?? make(scope);
    made.set(key, handler);
    return handler;
  };
}

/** Tests hand in their own deps. */
export function setDeps(d: WebDeps): void {
  deps = Promise.resolve(d);
}
