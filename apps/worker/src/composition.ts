import { AnthropicContentAI, type ContentApplication, createContentApplication, DEFAULT_TYPICAL_USAGE, Pricing, createContentAdapters } from "@slaag/core/content/server";
import { createIdentityAdapters, createIdentityApplication, type IdentityApplication, readIdentitySecrets, readIdentitySites } from "@slaag/core/identity/server";
import { createNotificationsAdapters, createNotificationsApplication, type NotificationsApplication, readNotificationsSecrets, readSendingSettings } from "@slaag/core/notifications/server";
import { type Db, PgBossJobQueue } from "@slaag/core/shared/adapters";
import { drizzle } from "@slaag/db/orm";
import { Pool } from "pg";
import { PgBoss } from "pg-boss";

/**
 * The worker's composition root, shared by every context in this process: one database pool,
 * pg-boss, and each context's application bound to its adapters.
 */
export interface WorkerDeps {
  db: Db;
  pool: Pool;
  boss: PgBoss;
  jobs: PgBossJobQueue;
  content: ContentApplication;
  identity: IdentityApplication;
  /** Built last: it reads the other contexts, and none of them calls it. */
  notifications: NotificationsApplication["forWorker"];
}

/** Identity alone, for the operator's commands: no pg-boss and no other context. */
export async function composeIdentity(db: Db, env: NodeJS.ProcessEnv): Promise<IdentityApplication> {
  const adapters = await createIdentityAdapters({ db, secrets: readIdentitySecrets(env), sites: readIdentitySites(env) });
  const identity = createIdentityApplication(adapters);
  // The worker serves no sign-in routes, but its sign-in provider still needs the hooks.
  adapters.signInHandlerFor({ app: "backOffice" }, identity.providerHooks);
  return identity;
}

export function openDatabase(env: NodeJS.ProcessEnv): { db: Db; pool: Pool; url: string } {
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const pool = new Pool({ connectionString: url, max: Number(env.DB_POOL_SIZE ?? 10) });
  return { db: drizzle(pool) as unknown as Db, pool, url };
}

export async function compose(env: NodeJS.ProcessEnv = process.env): Promise<WorkerDeps> {
  // Read first: a wrong setting stops the start before anything connects.
  const notificationsSettings = { secrets: readNotificationsSecrets(env), sending: readSendingSettings(env) };
  const { db, pool, url } = openDatabase(env);
  const identity = await composeIdentity(db, env);
  const boss = new PgBoss(url);
  await boss.start();
  const content = createContentApplication(
    createContentAdapters({
      db,
      // The Anthropic adapter is a stub in the first pass (CONTENT-IMPLEMENTATION.md).
      providers: [new AnthropicContentAI()],
      // Prices are configuration: none filled in yet, so costs record as 0.
      pricing: new Pricing({}, DEFAULT_TYPICAL_USAGE),
    }),
  );
  // Account, Prep and Billing aren't built: the alerts that need them stay switched off.
  const notifications = createNotificationsApplication(await createNotificationsAdapters({ db, ...notificationsSettings, identity: identity.forNotifications }));
  return { db, pool, boss, jobs: new PgBossJobQueue(boss), content, identity, notifications: notifications.forWorker };
}
