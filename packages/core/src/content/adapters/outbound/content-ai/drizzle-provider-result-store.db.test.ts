import { drizzle, sql } from "@slaag/db/orm";
import { Pool } from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import { DrizzleProviderResultStore } from "./drizzle-provider-result-store.js";
import type { ProviderJob } from "./provider-adapter.js";
import { LOST_IN_FLIGHT } from "./provider-result-store.js";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("DrizzleProviderResultStore on PostgreSQL", () => {
  const pool = url ? new Pool({ connectionString: url, max: 2 }) : undefined;
  const db = (pool ? drizzle(pool) : undefined) as unknown as Db;
  const store = new DrizzleProviderResultStore(db);
  afterAll(async () => pool?.end());
  beforeEach(async () => void (await db.execute(sql`delete from content.ai_provider_results where task_id like 'store-test:%'`)));

  const job = (id: string): ProviderJob => ({
    taskId: `store-test:${id}`,
    kind: "ai_review",
    input: { ignored: true },
    route: { provider: "openrouter", model: "m", promptVersion: "v1" },
    mode: "real_time",
  });
  const at = new Date("2026-12-14T10:00:00Z");
  const usage = { inputTokens: 10, outputTokens: 2, cachedInputTokens: 0, reportedCostUsd: 0.0001 };

  it("claims once, finishes, returns until acknowledged", async () => {
    expect(await store.claim("openrouter", job("a"), at)).toBe(true);
    expect(await store.claim("openrouter", job("a"), at)).toBe(false);
    expect((await store.finished("openrouter", 100)).filter((r) => r.taskId === "store-test:a")).toEqual([]);
    await store.finish("store-test:a", { status: "done", output: { verdict: "confident", reasons: [] }, usage }, at);
    const [r] = (await store.finished("openrouter", 100)).filter((x) => x.taskId === "store-test:a");
    expect(r).toEqual({ taskId: "store-test:a", kind: "ai_review", route: job("a").route, mode: "real_time", outcome: { status: "done", output: { verdict: "confident", reasons: [] }, usage } });
    await store.acknowledge("openrouter", ["store-test:a"]);
    expect((await store.finished("openrouter", 100)).some((x) => x.taskId === "store-test:a")).toBe(false);
  });

  it("expires calls lost in flight as transient failures", async () => {
    await store.claim("openrouter", job("b"), at);
    expect(await store.expireStale("openrouter", new Date(at.getTime() + 1), at)).toBeGreaterThanOrEqual(1);
    const [r] = (await store.finished("openrouter", 100)).filter((x) => x.taskId === "store-test:b");
    expect(r?.outcome).toEqual({ status: "failed", transient: true, message: LOST_IN_FLIGHT, usage: null });
  });
});
