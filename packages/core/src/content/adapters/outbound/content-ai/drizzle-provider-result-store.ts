import { contentSchema as c } from "@slaag/db";
import { and, asc, eq, inArray, isNotNull, isNull, like, lt, min, not, or, sql } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { AiTaskKind } from "../../../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../../../domain/ai-work/provenance.js";
import type { ProviderJob, ProviderResult } from "./provider-adapter.js";
import { LOST_IN_FLIGHT, type ProviderResultStore, RESERVED_PREFIX, type StaleCutoffs, type StoredHold, type StoredJob } from "./provider-result-store.js";

const t = c.aiProviderResults;
const h = c.aiProviderHolds;
const unfinished = isNull(t.finishedAt);
const reserved = like(t.batchId, `${RESERVED_PREFIX}%`);

/** ProviderResultStore on PostgreSQL (`content.ai_provider_results`), outside any unit of work. */
export class DrizzleProviderResultStore implements ProviderResultStore {
  constructor(private readonly db: Db) {}

  async claim(provider: string, job: ProviderJob, request: unknown, at: Date): Promise<boolean> {
    const rows = await this.db
      .insert(t)
      .values({ taskId: job.taskId, provider, kind: job.kind, route: job.route, mode: job.mode, request: request ?? null, claimedAt: at })
      .onConflictDoNothing({ target: t.taskId })
      .returning({ taskId: t.taskId });
    return rows.length > 0;
  }

  async finish(taskId: string, outcome: ProviderResult["outcome"], at: Date): Promise<void> {
    await this.db.update(t).set({ outcome, finishedAt: at, request: null }).where(and(eq(t.taskId, taskId), unfinished));
  }

  async finished(provider: string, limit: number): Promise<ProviderResult[]> {
    const rows = await this.db
      .select({ taskId: t.taskId, kind: t.kind, route: t.route, mode: t.mode, outcome: t.outcome })
      .from(t)
      .where(and(eq(t.provider, provider), isNotNull(t.finishedAt)))
      .orderBy(asc(t.finishedAt))
      .limit(limit);
    return rows.map((r) => ({
      taskId: r.taskId,
      kind: r.kind as AiTaskKind,
      route: r.route as AiRoute,
      mode: r.mode as ProviderResult["mode"],
      outcome: r.outcome as ProviderResult["outcome"],
    }));
  }

  async expireStale(provider: string, cutoffs: StaleCutoffs, at: Date): Promise<number> {
    const lost: ProviderResult["outcome"] = { status: "failed", transient: true, message: LOST_IN_FLIGHT, usage: null };
    const rows = await this.db
      .update(t)
      .set({ outcome: lost, finishedAt: at, request: null })
      .where(
        and(
          eq(t.provider, provider),
          unfinished,
          or(
            and(eq(t.mode, "real_time"), isNull(t.request), lt(t.claimedAt, cutoffs.realTimeBefore)),
            and(eq(t.mode, "batch"), reserved, lt(t.batchedAt, cutoffs.reservedBefore)),
            and(eq(t.mode, "batch"), isNotNull(t.batchId), not(reserved), lt(t.batchedAt, cutoffs.batchedBefore)),
          ),
        ),
      )
      .returning({ taskId: t.taskId });
    return rows.length;
  }

  async acknowledge(provider: string, taskIds: readonly string[]): Promise<void> {
    if (taskIds.length === 0) return;
    await this.db.delete(t).where(and(eq(t.provider, provider), inArray(t.taskId, [...taskIds])));
  }

  async waitingForBatch(provider: string) {
    const model = sql<string>`${t.route}->>'model'`;
    const rows = await this.db
      .select({ model, count: sql<number>`count(*)::int`, oldestClaimedAt: min(t.claimedAt) })
      .from(t)
      .where(and(eq(t.provider, provider), eq(t.mode, "batch"), isNull(t.batchId), unfinished))
      .groupBy(model);
    return rows.map((r) => ({ model: r.model, count: r.count, oldestClaimedAt: r.oldestClaimedAt ?? new Date(0) }));
  }

  async reserveForBatch(provider: string, model: string, limit: number, marker: string, at: Date): Promise<StoredJob[]> {
    // Atomic across processes: rows another process is reserving are skipped, not waited for.
    const picked = this.db
      .select({ taskId: t.taskId })
      .from(t)
      .where(and(eq(t.provider, provider), eq(t.mode, "batch"), isNull(t.batchId), unfinished, sql`${t.route}->>'model' = ${model}`))
      .orderBy(asc(t.claimedAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    const rows = await this.db
      .update(t)
      .set({ batchId: marker, batchedAt: at })
      .where(inArray(t.taskId, picked))
      .returning({ taskId: t.taskId, kind: t.kind, route: t.route, mode: t.mode, request: t.request, claimedAt: t.claimedAt });
    return rows.map((r) => ({ ...r, kind: r.kind as AiTaskKind, route: r.route as AiRoute, mode: r.mode as ProviderJob["mode"] }));
  }

  async assignBatch(marker: string, batchId: string, at: Date): Promise<void> {
    await this.db.update(t).set({ batchId, batchedAt: at, request: null }).where(and(eq(t.batchId, marker), unfinished));
  }

  async releaseReservation(marker: string): Promise<void> {
    await this.db.update(t).set({ batchId: null, batchedAt: null }).where(and(eq(t.batchId, marker), unfinished));
  }

  async convertToRealTime(marker: string, at: Date): Promise<void> {
    await this.db.update(t).set({ batchId: null, batchedAt: null, mode: "real_time", claimedAt: at }).where(and(eq(t.batchId, marker), unfinished));
  }

  async openBatches(provider: string) {
    const rows = await this.db
      .select({ batchId: t.batchId, taskId: t.taskId })
      .from(t)
      .where(and(eq(t.provider, provider), isNotNull(t.batchId), not(reserved), unfinished));
    const by = new Map<string, string[]>();
    for (const r of rows) if (r.batchId) by.set(r.batchId, [...(by.get(r.batchId) ?? []), r.taskId]);
    return [...by].map(([batchId, taskIds]) => ({ batchId, taskIds }));
  }

  async requeue(taskId: string, request: unknown, at: Date): Promise<void> {
    await this.db.update(t).set({ request, mode: "real_time", claimedAt: at }).where(and(eq(t.taskId, taskId), unfinished));
  }

  async takeQueued(provider: string, limit: number, at: Date): Promise<StoredJob[]> {
    // Lock, read the bodies, mark in flight: one transaction, rows other processes hold are skipped.
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select({ taskId: t.taskId, kind: t.kind, route: t.route, mode: t.mode, request: t.request })
        .from(t)
        .where(and(eq(t.provider, provider), eq(t.mode, "real_time"), isNotNull(t.request), unfinished))
        .orderBy(asc(t.claimedAt))
        .limit(limit)
        .for("update", { skipLocked: true });
      if (rows.length === 0) return [];
      await tx.update(t).set({ request: null, claimedAt: at }).where(inArray(t.taskId, rows.map((r) => r.taskId)));
      return rows.map((r) => ({ ...r, kind: r.kind as AiTaskKind, route: r.route as AiRoute, mode: r.mode as ProviderJob["mode"], claimedAt: at }));
    });
  }

  async countUnsent(provider: string): Promise<number> {
    const [r] = await this.db.select({ n: sql<number>`count(*)::int` }).from(t).where(and(eq(t.provider, provider), isNotNull(t.request), unfinished));
    return r?.n ?? 0;
  }

  async getHold(provider: string): Promise<StoredHold | null> {
    const [r] = await this.db.select().from(h).where(eq(h.provider, provider));
    return r ? { reason: r.reason as StoredHold["reason"], message: r.message, since: r.since } : null;
  }

  async setHold(provider: string, hold: StoredHold): Promise<boolean> {
    const rows = await this.db.insert(h).values({ provider, ...hold }).onConflictDoNothing({ target: h.provider }).returning({ provider: h.provider });
    return rows.length > 0;
  }

  async clearHold(provider: string): Promise<void> {
    await this.db.delete(h).where(eq(h.provider, provider));
  }
}
