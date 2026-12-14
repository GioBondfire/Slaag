import { drizzle, sql } from "@slaag/db/orm";
import { Pool } from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import { DrizzleProviderResultStore } from "./drizzle-provider-result-store.js";
import type { ProviderJob } from "./provider-adapter.js";
import { LOST_IN_FLIGHT } from "./provider-result-store.js";

const url = process.env.DATABASE_URL;
const P = "store-test-provider";

describe.skipIf(!url)("DrizzleProviderResultStore on PostgreSQL", () => {
  const pool = url ? new Pool({ connectionString: url, max: 4 }) : undefined;
  const db = (pool ? drizzle(pool) : undefined) as unknown as Db;
  const store = new DrizzleProviderResultStore(db);
  afterAll(async () => pool?.end());
  beforeEach(async () => {
    await db.execute(sql`delete from content.ai_provider_results where provider = ${P}`);
    await db.execute(sql`delete from content.ai_provider_holds where provider = ${P}`);
  });

  const job = (id: string, mode: ProviderJob["mode"] = "real_time", model = "m"): ProviderJob => ({
    taskId: `store-test:${id}`,
    kind: "ai_review",
    input: { ignored: true },
    route: { provider: P, model, promptVersion: "v1" },
    mode,
  });
  const at = new Date("2026-12-14T10:00:00Z");
  const later = (ms: number) => new Date(at.getTime() + ms);
  const never = { realTimeBefore: new Date(0), reservedBefore: new Date(0), batchedBefore: new Date(0) };
  const usage = { inputTokens: 10, outputTokens: 2, cachedInputTokens: 0, reportedCostUsd: 0.0001 };
  const done = { status: "done" as const, output: { verdict: "confident", reasons: [] }, usage };

  it("claims once, finishes, returns until acknowledged", async () => {
    expect(await store.claim(P, job("a"), null, at)).toBe(true);
    expect(await store.claim(P, job("a"), null, at)).toBe(false);
    expect(await store.finished(P, 100)).toEqual([]);
    await store.finish("store-test:a", done, at);
    expect(await store.finished(P, 100)).toEqual([{ taskId: "store-test:a", kind: "ai_review", route: job("a").route, mode: "real_time", outcome: done }]);
    await store.acknowledge(P, ["store-test:a"]);
    expect(await store.finished(P, 100)).toEqual([]);
  });

  it("expires real-time calls lost in flight as transient failures", async () => {
    await store.claim(P, job("b"), null, at);
    expect(await store.expireStale(P, { ...never, realTimeBefore: later(1) }, at)).toBe(1);
    expect((await store.finished(P, 100))[0]?.outcome).toEqual({ status: "failed", transient: true, message: LOST_IN_FLIGHT, usage: null });
  });

  it("groups waiting batch jobs by model and reserves them once", async () => {
    await store.claim(P, job("x1", "batch", "m1"), { body: 1 }, at);
    await store.claim(P, job("x2", "batch", "m1"), { body: 2 }, later(1000));
    await store.claim(P, job("y1", "batch", "m2"), { body: 3 }, at);
    await store.claim(P, job("rt", "real_time", "m1"), null, at);
    const waiting = (await store.waitingForBatch(P)).sort((a, b) => a.model.localeCompare(b.model));
    expect(waiting).toEqual([
      { model: "m1", count: 2, oldestClaimedAt: at },
      { model: "m2", count: 1, oldestClaimedAt: at },
    ]);
    const [r1, r2] = await Promise.all([store.reserveForBatch(P, "m1", 1, "reserved:one", at), store.reserveForBatch(P, "m1", 1, "reserved:two", at)]);
    expect([...(r1 ?? []), ...(r2 ?? [])].map((j) => j.taskId).sort()).toEqual(["store-test:x1", "store-test:x2"]);
    expect(r1?.[0]?.request ?? r2?.[0]?.request).toBeDefined();
    expect(await store.reserveForBatch(P, "m1", 10, "reserved:three", at)).toEqual([]);

    await store.assignBatch("reserved:one", "batch-A", at);
    await store.releaseReservation("reserved:two");
    expect(await store.openBatches(P)).toEqual([{ batchId: "batch-A", taskIds: [r1?.[0]?.taskId] }]);
    expect((await store.waitingForBatch(P)).find((w) => w.model === "m1")?.count).toBe(1);
  });

  it("turns a reservation into real-time jobs, and expires stuck reservations and batches", async () => {
    await store.claim(P, job("c1", "batch"), { body: 1 }, at);
    await store.claim(P, job("c2", "batch"), { body: 2 }, at);
    await store.claim(P, job("c3", "batch"), { body: 3 }, at);
    await store.reserveForBatch(P, "m", 1, "reserved:rt", at);
    await store.convertToRealTime("reserved:rt", later(5));
    expect((await store.waitingForBatch(P))[0]?.count).toBe(2);

    await store.reserveForBatch(P, "m", 1, "reserved:stuck", at);
    await store.reserveForBatch(P, "m", 1, "reserved:sent", at);
    await store.assignBatch("reserved:sent", "batch-B", at);
    expect(await store.expireStale(P, { realTimeBefore: new Date(0), reservedBefore: later(1), batchedBefore: new Date(0) }, at)).toBe(1);
    expect(await store.expireStale(P, { realTimeBefore: new Date(0), reservedBefore: new Date(0), batchedBefore: later(1) }, at)).toBe(1);
    expect(await store.openBatches(P)).toEqual([]);
    expect((await store.finished(P, 100)).map((r) => r.taskId).sort()).toHaveLength(2);
  });

  it("keeps one hold per provider until cleared", async () => {
    expect(await store.getHold(P)).toBeNull();
    await store.setHold(P, { reason: "out_of_credit", message: "402", since: at });
    await store.setHold(P, { reason: "key_refused", message: "401", since: later(1000) });
    expect(await store.getHold(P)).toEqual({ reason: "out_of_credit", message: "402", since: at });
    await store.clearHold(P);
    expect(await store.getHold(P)).toBeNull();
  });

  it("queues held real-time jobs without expiring them, and hands each out once", async () => {
    await store.claim(P, job("q1"), { body: "one" }, at);
    await store.claim(P, job("q2"), null, at);
    await store.requeue("store-test:q2", { body: "two" }, later(1));
    await store.claim(P, job("w", "batch"), { body: "batch" }, at);
    expect(await store.countUnsent(P)).toBe(3);
    expect(await store.expireStale(P, { ...never, realTimeBefore: later(60_000) }, at)).toBe(0);
    const [a, b] = await Promise.all([store.takeQueued(P, 1, later(2)), store.takeQueued(P, 1, later(2))]);
    const taken = [...(a ?? []), ...(b ?? [])];
    expect(taken.map((j) => j.request).sort()).toEqual([{ body: "one" }, { body: "two" }]);
    expect(await store.takeQueued(P, 10, later(3))).toEqual([]);
    expect(await store.countUnsent(P)).toBe(1); // the batch job
    // Now in flight: they expire like any real-time call.
    expect(await store.expireStale(P, { ...never, realTimeBefore: later(60_000) }, at)).toBe(2);
  });
});
