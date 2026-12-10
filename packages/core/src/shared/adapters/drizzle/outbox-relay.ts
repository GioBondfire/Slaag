import { systemSchema } from "@slaag/db";
import { asc, eq, inArray, isNull, sql } from "@slaag/db/orm";
import type { DeliveredEvent } from "../../ports/event-publisher.js";
import type { Db } from "./types.js";

export type DeliveredEventHandler = (event: DeliveredEvent) => Promise<void>;

/**
 * Relays outbox rows to handlers, at least once: a batch is locked (SKIP LOCKED, so several
 * workers can relay), handed to every handler for its type, and marked relayed. A handler that
 * throws leaves the row for the next pass (attempts counted). Handlers are idempotent by event ID.
 * v1 runs handlers in-process from the worker; fanning out through pg-boss jobs is left
 * (CONTENT-IMPLEMENTATION.md).
 */
export class OutboxRelay {
  constructor(
    private readonly db: Db,
    private readonly handlers: Record<string, DeliveredEventHandler[]>,
  ) {}

  async relayOnce(batch = 50): Promise<{ relayed: number; failed: number }> {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(systemSchema.outbox)
        .where(isNull(systemSchema.outbox.relayedAt))
        .orderBy(asc(systemSchema.outbox.id))
        .limit(batch)
        .for("update", { skipLocked: true });
      let relayed = 0;
      let failed = 0;
      const done: bigint[] = [];
      for (const row of rows) {
        const event: DeliveredEvent = { eventId: row.eventId, type: row.type, occurredAt: row.occurredAt, payload: row.payload };
        try {
          for (const h of this.handlers[row.type] ?? []) await h(event);
          done.push(row.id);
          relayed++;
        } catch {
          failed++;
          await tx.update(systemSchema.outbox).set({ attempts: sql`${systemSchema.outbox.attempts} + 1` }).where(eq(systemSchema.outbox.id, row.id));
          break; // keep order: later events wait for this one
        }
      }
      if (done.length > 0) await tx.update(systemSchema.outbox).set({ relayedAt: new Date() }).where(inArray(systemSchema.outbox.id, done));
      return { relayed, failed };
    });
  }
}
