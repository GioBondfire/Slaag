import { type ContentApplication, createContentApplication } from "@slaag/core/content";
import { AnthropicContentAI, DEFAULT_TYPICAL_USAGE, Pricing, postgresContentAdapters } from "@slaag/core/content/adapters";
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

let deps: BackofficeDeps | undefined;

export function getDeps(env: NodeJS.ProcessEnv = process.env): BackofficeDeps {
  if (deps) return deps;
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const db = drizzle(new Pool({ connectionString: url, max: Number(env.DB_POOL_SIZE ?? 10) })) as unknown as Db;
  deps = {
    content: createContentApplication(
      postgresContentAdapters({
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
