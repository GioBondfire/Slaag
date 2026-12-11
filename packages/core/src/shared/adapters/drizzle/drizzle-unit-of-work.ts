import { randomUUID } from "node:crypto";
import { systemSchema } from "@slaag/db";
import type { DomainEvent, EventPublisher } from "../../ports/event-publisher.js";
import type { UnitOfWork, UnitOfWorkContext } from "../../ports/unit-of-work.js";
import type { Db } from "./types.js";

/** The outbox order key of an event: events with the same key are delivered in order. */
export type OrderKeyOf = (event: DomainEvent) => string;

/** Writes events to system.outbox in the caller's transaction (transactional outbox). */
export class DrizzleOutboxPublisher implements EventPublisher {
  constructor(
    private readonly tx: Db,
    private readonly context: string,
    /** Default: one key for the whole context (strict order, so one failing event holds back all). */
    private readonly orderKeyOf: OrderKeyOf = () => context,
  ) {}
  async publish(events: readonly DomainEvent[]): Promise<void> {
    if (events.length === 0) return;
    await this.tx.insert(systemSchema.outbox).values(
      events.map((e) => ({
        eventId: randomUUID(),
        context: this.context,
        orderKey: this.orderKeyOf(e),
        type: e.type,
        payload: e.payload as object,
        occurredAt: e.occurredAt,
      })),
    );
  }
}

/**
 * UnitOfWork over one PostgreSQL transaction. Each context supplies its repository builder
 * (Content: `contentRepositories`); shared/ imports no context (decision 2026-12-09).
 */
export class DrizzleUnitOfWork<Repos> implements UnitOfWork<Repos> {
  constructor(
    private readonly db: Db,
    private readonly buildRepos: (tx: Db) => Repos,
    private readonly context: string,
    private readonly orderKeyOf?: OrderKeyOf,
  ) {}

  run<T>(work: (ctx: UnitOfWorkContext<Repos>) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => work({ repos: this.buildRepos(tx as unknown as Db), events: new DrizzleOutboxPublisher(tx as unknown as Db, this.context, this.orderKeyOf) }));
  }
}
