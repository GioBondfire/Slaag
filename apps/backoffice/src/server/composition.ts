import { AnthropicContentAI, type ContentApplication, createContentApplication, DEFAULT_TYPICAL_USAGE, Pricing, createContentAdapters } from "@slaag/core/content/server";
import {
  createIdentityAdapters,
  createIdentityApplication,
  type IdentityApplication,
  readIdentitySecrets,
  readIdentitySites,
  type SignInHandler,
} from "@slaag/core/identity/server";
import { createNotificationsAdapters, createNotificationsApplication, type NotificationsApplication, readNotificationsSecrets } from "@slaag/core/notifications/server";
import type { Db } from "@slaag/core/shared/adapters";
import { drizzle } from "@slaag/db/orm";
import { Pool } from "pg";

/**
 * The back office's composition root (server-only: import it only from server functions and
 * middleware). Builds the outbound adapters once per server process and binds Content's use cases
 * and queries to them (`deps.content`).
 */
export interface BackofficeDeps {
  content: ContentApplication;
}

/** Identity for staff, and Notifications, which reads it. Only the parts the back office may use. */
export interface BackofficeIdentity {
  forBackOfficeResolver: IdentityApplication["forBackOfficeResolver"];
  forBackOffice: IdentityApplication["forBackOffice"];
  signIn: SignInHandler;
  /** Delivery history and the two staff actions on it. */
  notifications: NotificationsApplication["forBackOffice"];
  /** The back office's own address: what a change's `Origin` must be (I53). */
  origin: string;
  hasGoogle: boolean;
  /** Proxies in front of this server that append to X-Forwarded-For (TRUSTED_PROXY_HOPS). */
  trustedProxyHops: number;
}

let deps: BackofficeDeps | undefined;
let db: Db | undefined;
let identity: Promise<BackofficeIdentity> | undefined;

function database(env: NodeJS.ProcessEnv): Db {
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  db ??= drizzle(new Pool({ connectionString: url, max: Number(env.DB_POOL_SIZE ?? 10) })) as unknown as Db;
  return db;
}

export function getDeps(env: NodeJS.ProcessEnv = process.env): BackofficeDeps {
  if (deps) return deps;
  const db = database(env);
  deps = {
    content: createContentApplication(
      createContentAdapters({
        db,
        providers: [new AnthropicContentAI()], // stub in the first pass
        pricing: new Pricing({}, DEFAULT_TYPICAL_USAGE),
      }),
    ),
  };
  return deps;
}

/** Tests and scripts can hand in their own deps (e.g. Content on fakes). */
export function setDeps(d: BackofficeDeps): void {
  deps = d;
}

/** Identity is built on first use because loading its signing keys takes a moment. A failure is not kept. */
export function getIdentity(env: NodeJS.ProcessEnv = process.env): Promise<BackofficeIdentity> {
  identity ??= composeIdentity(env).catch((err) => {
    identity = undefined;
    throw err;
  });
  return identity;
}

async function composeIdentity(env: NodeJS.ProcessEnv): Promise<BackofficeIdentity> {
  const secrets = readIdentitySecrets(env);
  const sites = readIdentitySites(env);
  const notificationsSecrets = readNotificationsSecrets(env);
  const adapters = await createIdentityAdapters({ db: database(env), secrets, sites });
  const { forBackOfficeResolver, forBackOffice, forNotifications, providerHooks } = createIdentityApplication(adapters);
  const notifications = createNotificationsApplication(await createNotificationsAdapters({ db: database(env), secrets: notificationsSecrets, identity: forNotifications }));
  return {
    forBackOfficeResolver,
    forBackOffice,
    notifications: notifications.forBackOffice,
    signIn: adapters.signInHandlerFor({ app: "backOffice" }, providerHooks),
    origin: sites.backOffice.origin,
    hasGoogle: sites.backOffice.google !== null,
    trustedProxyHops: Number(env.TRUSTED_PROXY_HOPS ?? 1),
  };
}

export function setIdentity(i: BackofficeIdentity): void {
  identity = Promise.resolve(i);
}
