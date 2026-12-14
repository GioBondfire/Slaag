import { type ContentApplication, contentAiFromEnv, createContentApplication, postgresContentAdapters } from "@slaag/core/content/server";
import { type Db, PgBossJobQueue, staffAlertsFromEnv } from "@slaag/core/shared/adapters";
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
}

export async function compose(env: NodeJS.ProcessEnv = process.env): Promise<WorkerDeps> {
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const pool = new Pool({ connectionString: url, max: Number(env.DB_POOL_SIZE ?? 10) });
  const db = drizzle(pool) as unknown as Db;
  const boss = new PgBoss(url);
  await boss.start();
  const content = createContentApplication(
    // AI providers, prices and fallback routes from the environment (OPENROUTER_API_KEY, OPENROUTER_MODEL).
    postgresContentAdapters({ db, ...contentAiFromEnv(env, db, staffAlertsFromEnv(env)) }),
  );
  return { db, pool, boss, jobs: new PgBossJobQueue(boss), content };
}
