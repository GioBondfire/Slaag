import { type ContentApplication, contentAiFromEnv, createContentApplication, postgresContentAdapters } from "@slaag/core/content/server";
import { type Db, staffAlertsFromEnv } from "@slaag/core/shared/adapters";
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

let deps: BackofficeDeps | undefined;

export function getDeps(env: NodeJS.ProcessEnv = process.env): BackofficeDeps {
  if (deps) return deps;
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const db = drizzle(new Pool({ connectionString: url, max: Number(env.DB_POOL_SIZE ?? 10) })) as unknown as Db;
  deps = {
    content: createContentApplication(
      // AI providers, prices and fallback routes from the environment (OPENROUTER_API_KEY, OPENROUTER_MODEL).
      postgresContentAdapters({ db, ...contentAiFromEnv(env, db, staffAlertsFromEnv(env)) }),
    ),
  };
  return deps;
}

/** Tests and scripts can hand in their own deps (e.g. Content on fakes). */
export function setDeps(d: BackofficeDeps): void {
  deps = d;
}
