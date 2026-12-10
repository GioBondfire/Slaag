import { type ContentApplication, createContentApplication } from "@slaag/core/content";
import { AnthropicContentAI, DEFAULT_TYPICAL_USAGE, Pricing, postgresContentAdapters } from "@slaag/core/content/adapters";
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
}

export async function compose(env: NodeJS.ProcessEnv = process.env): Promise<WorkerDeps> {
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const pool = new Pool({ connectionString: url, max: Number(env.DB_POOL_SIZE ?? 10) });
  const db = drizzle(pool) as unknown as Db;
  const boss = new PgBoss(url);
  await boss.start();
  const content = createContentApplication(
    postgresContentAdapters({
      db,
      // The Anthropic adapter is a stub in the first pass (CONTENT-IMPLEMENTATION.md).
      providers: [new AnthropicContentAI()],
      // Prices are configuration: none filled in yet, so costs record as 0.
      pricing: new Pricing({}, DEFAULT_TYPICAL_USAGE),
    }),
  );
  return { db, pool, boss, jobs: new PgBossJobQueue(boss), content };
}
