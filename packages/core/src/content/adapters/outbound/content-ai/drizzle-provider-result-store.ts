import { contentSchema as c } from "@slaag/db";
import { and, eq, inArray, isNotNull, isNull, lt } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { AiTaskKind } from "../../../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../../../domain/ai-work/provenance.js";
import type { ProviderJob, ProviderResult } from "./provider-adapter.js";
import { LOST_IN_FLIGHT, type ProviderResultStore } from "./provider-result-store.js";

const t = c.aiProviderResults;

/** ProviderResultStore on PostgreSQL (`content.ai_provider_results`), outside any unit of work. */
export class DrizzleProviderResultStore implements ProviderResultStore {
  constructor(private readonly db: Db) {}

  async claim(provider: string, job: ProviderJob, at: Date): Promise<boolean> {
    const rows = await this.db
      .insert(t)
      .values({ taskId: job.taskId, provider, kind: job.kind, route: job.route, mode: job.mode, outcome: null, claimedAt: at, finishedAt: null })
      .onConflictDoNothing({ target: t.taskId })
      .returning({ taskId: t.taskId });
    return rows.length > 0;
  }

  async finish(taskId: string, outcome: ProviderResult["outcome"], at: Date): Promise<void> {
    await this.db.update(t).set({ outcome, finishedAt: at }).where(and(eq(t.taskId, taskId), isNull(t.finishedAt)));
  }

  async finished(provider: string, limit: number): Promise<ProviderResult[]> {
    const rows = await this.db
      .select()
      .from(t)
      .where(and(eq(t.provider, provider), isNotNull(t.finishedAt)))
      .orderBy(t.finishedAt)
      .limit(limit);
    return rows.map((r) => ({
      taskId: r.taskId,
      kind: r.kind as AiTaskKind,
      route: r.route as AiRoute,
      mode: r.mode as ProviderResult["mode"],
      outcome: r.outcome as ProviderResult["outcome"],
    }));
  }

  async expireStale(provider: string, claimedBefore: Date, at: Date): Promise<number> {
    const lost: ProviderResult["outcome"] = { status: "failed", transient: true, message: LOST_IN_FLIGHT, usage: null };
    const rows = await this.db
      .update(t)
      .set({ outcome: lost, finishedAt: at })
      .where(and(eq(t.provider, provider), isNull(t.finishedAt), lt(t.claimedAt, claimedBefore)))
      .returning({ taskId: t.taskId });
    return rows.length;
  }

  async acknowledge(provider: string, taskIds: readonly string[]): Promise<void> {
    if (taskIds.length === 0) return;
    await this.db.delete(t).where(and(eq(t.provider, provider), inArray(t.taskId, [...taskIds])));
  }
}
