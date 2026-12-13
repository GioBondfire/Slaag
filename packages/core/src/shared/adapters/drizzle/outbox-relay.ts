import { systemSchema } from "@slaag/db";
import { and, asc, eq, isNull, lte, or, sql } from "@slaag/db/orm";
import type { DeliveredEvent } from "../../ports/event-publisher.js";
import type { Db } from "./types.js";

export type DeliveredEventHandler = (event: DeliveredEvent) => Promise<void>;

/** Where the relay reports failures (the worker passes its logger; default: console). */
export interface RelayLog {
  /** A handler failed; the event will be retried. */
  retrying(event: { eventId: string; type: string; orderKey: string; attempts: number; retryInMs: number }, err: unknown): void;
  /** A handler failed too often; the event is parked and its key moves on. */
  parked(event: { eventId: string; type: string; orderKey: string; attempts: number }, err: unknown): void;
}

export const consoleRelayLog: RelayLog = {
  retrying: (e, err) => console.warn(`outbox: ${e.type} ${e.eventId} (${e.orderKey}) failed, attempt ${e.attempts}; retry in ${e.retryInMs} ms`, err),
  parked: (e, err) => console.error(`outbox: ${e.type} ${e.eventId} (${e.orderKey}) PARKED after ${e.attempts} attempts`, err),
};

export interface RelayOptions {
  /** Attempts before an event is parked. Default 10. */
  maxAttempts?: number;
  /** Delay before retry n (1-based). Default: 1 s doubling, at most 5 min. */
  backoffMs?: (attempt: number) => number;
  log?: RelayLog;
}

const defaultBackoff = (attempt: number) => Math.min(1000 * 2 ** (attempt - 1), 300_000);

/**
 * Relays outbox rows to handlers, at least once. Handlers are idempotent by event ID.
 *
 * Order is kept per order key (the aggregate that raised the event): a pass takes the oldest
 * waiting event of each key, so events of one key are delivered one after another while other
 * keys flow. A handler that throws is logged and retried with back-off; its key waits meanwhile.
 * After `maxAttempts` the event is parked: it is no longer retried and no longer holds back its
 * key. Parked rows stay in system.outbox (`parked_at`, `last_error`); clearing `parked_at` and
 * `attempts` re-queues one.
 *
 * Rows are locked FOR UPDATE SKIP LOCKED, so several workers can relay. v1 runs handlers
 * in-process from the worker; fanning out through pg-boss jobs is left (CONTENT-IMPLEMENTATION.md).
 */
export class OutboxRelay {
  private readonly maxAttempts: number;
  private readonly backoffMs: (attempt: number) => number;
  private readonly log: RelayLog;

  constructor(
    private readonly db: Db,
    private readonly handlers: Record<string, DeliveredEventHandler[]>,
    options: RelayOptions = {},
  ) {
    this.maxAttempts = options.maxAttempts ?? 10;
    this.backoffMs = options.backoffMs ?? defaultBackoff;
    this.log = options.log ?? consoleRelayLog;
  }

  async relayOnce(batch = 50): Promise<{ relayed: number; failed: number; parked: number }> {
    const o = systemSchema.outbox;
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(o)
        .where(
          and(
            isNull(o.relayedAt),
            isNull(o.parkedAt),
            or(isNull(o.nextAttemptAt), lte(o.nextAttemptAt, sql`now()`)),
            // The oldest waiting event of its key: no earlier event of the key is still waiting.
            sql`not exists (select 1 from ${o} as p where p.order_key = ${o.orderKey} and p.id < ${o.id} and p.relayed_at is null and p.parked_at is null)`,
          ),
        )
        .orderBy(asc(o.id))
        .limit(batch)
        .for("update", { skipLocked: true });
      let relayed = 0;
      let failed = 0;
      let parked = 0;
      for (const row of rows) {
        const event: DeliveredEvent = { eventId: row.eventId, type: row.type, occurredAt: row.occurredAt, payload: row.payload };
        try {
          for (const h of this.handlers[row.type] ?? []) await h(event);
          await tx.update(o).set({ relayedAt: new Date(), lastError: null }).where(eq(o.id, row.id));
          relayed++;
        } catch (err) {
          const attempts = row.attempts + 1;
          const lastError = describe(err);
          const info = { eventId: row.eventId, type: row.type, orderKey: row.orderKey, attempts };
          if (attempts >= this.maxAttempts) {
            await tx.update(o).set({ attempts, lastError, parkedAt: new Date(), nextAttemptAt: null }).where(eq(o.id, row.id));
            this.log.parked(info, err);
            parked++;
          } else {
            const retryInMs = this.backoffMs(attempts);
            await tx
              .update(o)
              .set({ attempts, lastError, nextAttemptAt: sql`now() + ${`${retryInMs} milliseconds`}::interval` })
              .where(eq(o.id, row.id));
            this.log.retrying({ ...info, retryInMs }, err);
            failed++;
          }
        }
      }
      return { relayed, failed, parked };
    });
  }
}

function describe(err: unknown): string {
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  return text.slice(0, 2000);
}
