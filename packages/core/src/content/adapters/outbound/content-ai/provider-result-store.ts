import type { ProviderJob, ProviderResult } from "./provider-adapter.js";

/**
 * Where a real-time provider adapter keeps a task between submit and acknowledge. Durable in
 * production (PostgreSQL), because the process that submits a task (back office or worker) is not
 * always the one that collects it (worker). Rows are keyed on task ID, so submit is idempotent.
 */
export interface ProviderResultStore {
  /** Records the job as pending. False when the task ID is already held (do not call the provider again). */
  claim(provider: string, job: ProviderJob, at: Date): Promise<boolean>;
  /** Stores the finished outcome of a claimed job. */
  finish(taskId: string, outcome: ProviderResult["outcome"], at: Date): Promise<void>;
  /** Finished, unacknowledged results of this provider. */
  finished(provider: string, limit: number): Promise<ProviderResult[]>;
  /**
   * Pending jobs claimed before `claimedBefore` are taken as lost (the process calling the provider
   * died) and finish as transient failures, so Content retries them instead of waiting forever.
   */
  expireStale(provider: string, claimedBefore: Date, at: Date): Promise<number>;
  /** Forgets these task IDs (unknown IDs are ignored). */
  acknowledge(provider: string, taskIds: readonly string[]): Promise<void>;
}

export const LOST_IN_FLIGHT = "provider_call_lost_in_flight";

type Row = { provider: string; job: ProviderJob; claimedAt: Date; outcome: ProviderResult["outcome"] | null };

const toResult = (r: Row & { outcome: ProviderResult["outcome"] }): ProviderResult => ({
  taskId: r.job.taskId,
  kind: r.job.kind,
  route: r.job.route,
  mode: r.job.mode,
  outcome: r.outcome,
});

/** In-process store, for tests and single-process tools. */
export class InMemoryProviderResultStore implements ProviderResultStore {
  private rows = new Map<string, Row>();

  async claim(provider: string, job: ProviderJob, at: Date): Promise<boolean> {
    if (this.rows.has(job.taskId)) return false;
    this.rows.set(job.taskId, { provider, job, claimedAt: at, outcome: null });
    return true;
  }
  async finish(taskId: string, outcome: ProviderResult["outcome"]): Promise<void> {
    const r = this.rows.get(taskId);
    if (r && r.outcome === null) r.outcome = outcome;
  }
  async finished(provider: string, limit: number): Promise<ProviderResult[]> {
    const out: ProviderResult[] = [];
    for (const r of this.rows.values()) {
      if (out.length >= limit) break;
      if (r.provider === provider && r.outcome !== null) out.push(toResult(r as Row & { outcome: ProviderResult["outcome"] }));
    }
    return out;
  }
  async expireStale(provider: string, claimedBefore: Date): Promise<number> {
    let n = 0;
    for (const r of this.rows.values()) {
      if (r.provider === provider && r.outcome === null && r.claimedAt < claimedBefore) {
        r.outcome = { status: "failed", transient: true, message: LOST_IN_FLIGHT, usage: null };
        n++;
      }
    }
    return n;
  }
  async acknowledge(provider: string, taskIds: readonly string[]): Promise<void> {
    for (const id of taskIds) if (this.rows.get(id)?.provider === provider) this.rows.delete(id);
  }
}
