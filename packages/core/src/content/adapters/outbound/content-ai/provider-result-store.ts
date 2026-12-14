import type { AiProviderHold } from "../../../application/ports/content-ai.js";
import type { ProviderJob, ProviderResult } from "./provider-adapter.js";

/** A stored hold: why a provider stopped taking work, and since when. */
export type StoredHold = Pick<AiProviderHold, "reason" | "message" | "since">;

/** A job as the store keeps it: everything but the task input, plus the provider request body. */
export interface StoredJob {
  taskId: string;
  kind: ProviderJob["kind"];
  route: ProviderJob["route"];
  mode: ProviderJob["mode"];
  /** The provider request body, kept while a batch job waits to be sent. Null for real-time jobs. */
  request: unknown;
  claimedAt: Date;
}

/** Cut-offs for `expireStale`: anything claimed, reserved or batched before them is taken as lost. */
export interface StaleCutoffs {
  /** Real-time calls still pending (the process making the call died). */
  realTimeBefore: Date;
  /** Batch jobs reserved for a batch submit that never recorded its batch ID (crash mid-submit). */
  reservedBefore: Date;
  /** Batch jobs in a provider batch that never reported them (past the provider's window). */
  batchedBefore: Date;
}

/**
 * Where a provider adapter keeps a task between submit and acknowledge. Provider-neutral: rows
 * carry a provider name, Slaag's own outcome shape and, for batch jobs, an opaque provider batch
 * ID. Durable in production (PostgreSQL), because the process that submits a task (back office or
 * worker) is not always the one that collects it (worker). Keyed on task ID, so submit is idempotent.
 *
 * A row is in one of these states:
 * - real time, in flight: mode real_time, no request body, no outcome (a call is being made);
 * - real time, queued: mode real_time, a request body, no outcome (held, to be sent on resume);
 * - batch, waiting: mode batch, no batch ID, no outcome (to be sent with the next batch);
 * - batch, reserved: batch ID `reserved:…` (a batch submit is in progress);
 * - batch, in a batch: the provider's batch ID, no outcome;
 * - finished: an outcome, until acknowledged.
 */
export interface ProviderResultStore {
  /** Records the job. False when the task ID is already held (do not send it again). */
  claim(provider: string, job: ProviderJob, request: unknown, at: Date): Promise<boolean>;
  /** Stores the outcome of a job that has none yet. */
  finish(taskId: string, outcome: ProviderResult["outcome"], at: Date): Promise<void>;
  /** Finished, unacknowledged results of this provider. */
  finished(provider: string, limit: number): Promise<ProviderResult[]>;
  /** Unfinished jobs past a cut-off finish as transient failures, so Content retries them. */
  expireStale(provider: string, cutoffs: StaleCutoffs, at: Date): Promise<number>;
  /** Forgets these task IDs (unknown IDs are ignored). */
  acknowledge(provider: string, taskIds: readonly string[]): Promise<void>;

  /** Batch jobs waiting to be sent, per model. */
  waitingForBatch(provider: string): Promise<{ model: string; count: number; oldestClaimedAt: Date }[]>;
  /** Reserves up to `limit` waiting jobs of one model under `marker` (atomically; safe across processes). */
  reserveForBatch(provider: string, model: string, limit: number, marker: string, at: Date): Promise<StoredJob[]>;
  /** Replaces a reservation marker by the provider's batch ID once the batch is accepted. */
  assignBatch(marker: string, batchId: string, at: Date): Promise<void>;
  /** Puts reserved jobs back to waiting (the batch submit failed and can be tried again). */
  releaseReservation(marker: string): Promise<void>;
  /** Turns reserved jobs into real-time jobs claimed at `at` (the provider would not take them as a batch). */
  convertToRealTime(marker: string, at: Date): Promise<void>;
  /** Provider batches with unfinished jobs, with those jobs' task IDs. */
  openBatches(provider: string): Promise<{ batchId: string; taskIds: string[] }[]>;

  /** Puts a real-time job back in the queue with its request body (held: not sent, not expired). */
  requeue(taskId: string, request: unknown, at: Date): Promise<void>;
  /** Takes up to `limit` queued real-time jobs to send now (atomically; they become in flight at `at`). */
  takeQueued(provider: string, limit: number, at: Date): Promise<StoredJob[]>;
  /** Unfinished jobs not yet sent (queued real time and waiting batch jobs). */
  countUnsent(provider: string): Promise<number>;

  /** The provider's hold, shared by every process. */
  getHold(provider: string): Promise<StoredHold | null>;
  /** Holds the provider. True when this call started the hold; false if it was already held (first hold kept). */
  setHold(provider: string, hold: StoredHold): Promise<boolean>;
  clearHold(provider: string): Promise<void>;
}

export const LOST_IN_FLIGHT = "provider_call_lost_in_flight";
export const RESERVED_PREFIX = "reserved:";

const lost: ProviderResult["outcome"] = { status: "failed", transient: true, message: LOST_IN_FLIGHT, usage: null };

type Row = StoredJob & { provider: string; batchId: string | null; batchedAt: Date | null; outcome: ProviderResult["outcome"] | null };

/** In-process store, for tests and single-process tools. */
export class InMemoryProviderResultStore implements ProviderResultStore {
  private rows = new Map<string, Row>();
  private holds = new Map<string, StoredHold>();

  /** Test access to a row's state. */
  row(taskId: string): Readonly<Row> | undefined {
    return this.rows.get(taskId);
  }

  async claim(provider: string, job: ProviderJob, request: unknown, at: Date): Promise<boolean> {
    if (this.rows.has(job.taskId)) return false;
    this.rows.set(job.taskId, { provider, taskId: job.taskId, kind: job.kind, route: job.route, mode: job.mode, request, claimedAt: at, batchId: null, batchedAt: null, outcome: null });
    return true;
  }
  async finish(taskId: string, outcome: ProviderResult["outcome"]): Promise<void> {
    const r = this.rows.get(taskId);
    if (r && r.outcome === null) {
      r.outcome = outcome;
      r.request = null;
    }
  }
  async finished(provider: string, limit: number): Promise<ProviderResult[]> {
    const out: ProviderResult[] = [];
    for (const r of this.rows.values()) {
      if (out.length >= limit) break;
      if (r.provider === provider && r.outcome !== null) out.push({ taskId: r.taskId, kind: r.kind, route: r.route, mode: r.mode, outcome: r.outcome });
    }
    return out;
  }
  async expireStale(provider: string, c: StaleCutoffs): Promise<number> {
    let n = 0;
    for (const r of this.rows.values()) {
      if (r.provider !== provider || r.outcome !== null) continue;
      const stale =
        r.mode === "real_time"
          ? r.request === null && r.claimedAt < c.realTimeBefore
          : r.batchId?.startsWith(RESERVED_PREFIX)
            ? (r.batchedAt ?? r.claimedAt) < c.reservedBefore
            : r.batchId !== null && (r.batchedAt ?? r.claimedAt) < c.batchedBefore;
      if (stale) {
        r.outcome = lost;
        n++;
      }
    }
    return n;
  }
  async acknowledge(provider: string, taskIds: readonly string[]): Promise<void> {
    for (const id of taskIds) if (this.rows.get(id)?.provider === provider) this.rows.delete(id);
  }

  private waiting(provider: string): Row[] {
    return [...this.rows.values()].filter((r) => r.provider === provider && r.mode === "batch" && r.batchId === null && r.outcome === null);
  }
  async waitingForBatch(provider: string) {
    const by = new Map<string, { model: string; count: number; oldestClaimedAt: Date }>();
    for (const r of this.waiting(provider)) {
      const g = by.get(r.route.model) ?? { model: r.route.model, count: 0, oldestClaimedAt: r.claimedAt };
      g.count++;
      if (r.claimedAt < g.oldestClaimedAt) g.oldestClaimedAt = r.claimedAt;
      by.set(r.route.model, g);
    }
    return [...by.values()];
  }
  async reserveForBatch(provider: string, model: string, limit: number, marker: string, at: Date): Promise<StoredJob[]> {
    const picked = this.waiting(provider)
      .filter((r) => r.route.model === model)
      .sort((a, b) => a.claimedAt.getTime() - b.claimedAt.getTime())
      .slice(0, limit);
    for (const r of picked) {
      r.batchId = marker;
      r.batchedAt = at;
    }
    return picked.map(({ taskId, kind, route, mode, request, claimedAt }) => ({ taskId, kind, route, mode, request, claimedAt }));
  }
  private reserved(marker: string): Row[] {
    return [...this.rows.values()].filter((r) => r.batchId === marker && r.outcome === null);
  }
  async assignBatch(marker: string, batchId: string, at: Date): Promise<void> {
    for (const r of this.reserved(marker)) {
      r.batchId = batchId;
      r.batchedAt = at;
      r.request = null;
    }
  }
  async releaseReservation(marker: string): Promise<void> {
    for (const r of this.reserved(marker)) {
      r.batchId = null;
      r.batchedAt = null;
    }
  }
  async convertToRealTime(marker: string, at: Date): Promise<void> {
    for (const r of this.reserved(marker)) {
      r.batchId = null;
      r.batchedAt = null;
      r.mode = "real_time";
      r.claimedAt = at;
    }
  }
  async openBatches(provider: string) {
    const by = new Map<string, string[]>();
    for (const r of this.rows.values()) {
      if (r.provider !== provider || r.outcome !== null || r.batchId === null || r.batchId.startsWith(RESERVED_PREFIX)) continue;
      by.set(r.batchId, [...(by.get(r.batchId) ?? []), r.taskId]);
    }
    return [...by].map(([batchId, taskIds]) => ({ batchId, taskIds }));
  }

  async requeue(taskId: string, request: unknown, at: Date): Promise<void> {
    const r = this.rows.get(taskId);
    if (r && r.outcome === null) {
      r.request = request;
      r.mode = "real_time";
      r.claimedAt = at;
    }
  }
  async takeQueued(provider: string, limit: number, at: Date): Promise<StoredJob[]> {
    const picked = [...this.rows.values()]
      .filter((r) => r.provider === provider && r.mode === "real_time" && r.request !== null && r.outcome === null)
      .sort((a, b) => a.claimedAt.getTime() - b.claimedAt.getTime())
      .slice(0, limit);
    const out = picked.map(({ taskId, kind, route, mode, request }) => ({ taskId, kind, route, mode, request, claimedAt: at }));
    for (const r of picked) {
      r.request = null;
      r.claimedAt = at;
    }
    return out;
  }
  async countUnsent(provider: string): Promise<number> {
    return [...this.rows.values()].filter((r) => r.provider === provider && r.outcome === null && r.request !== null).length;
  }
  async getHold(provider: string): Promise<StoredHold | null> {
    return this.holds.get(provider) ?? null;
  }
  async setHold(provider: string, hold: StoredHold): Promise<boolean> {
    if (this.holds.has(provider)) return false;
    this.holds.set(provider, hold);
    return true;
  }
  async clearHold(provider: string): Promise<void> {
    this.holds.delete(provider);
  }
}
