import { randomUUID } from "node:crypto";
import { systemSchema } from "@slaag/db";
import type { DomainEvent, EventPublisher } from "../../ports/event-publisher.js";
import type { UnitOfWork, UnitOfWorkContext } from "../../ports/unit-of-work.js";
import type { Db } from "./types.js";

/** Writes events to system.outbox in the caller's transaction (transactional outbox). */
export class DrizzleOutboxPublisher implements EventPublisher {
  constructor(
    private readonly tx: Db,
    private readonly context: string,
  ) {}
  async publish(events: readonly DomainEvent[]): Promise<void> {
    if (events.length === 0) return;
    await this.tx.insert(systemSchema.outbox).values(
      events.map((e) => ({ eventId: randomUUID(), context: this.context, type: e.type, payload: e.payload as object, occurredAt: e.occurredAt })),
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
  ) {}

  run<T>(work: (ctx: UnitOfWorkContext<Repos>) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => work({ repos: this.buildRepos(tx as unknown as Db), events: new DrizzleOutboxPublisher(tx as unknown as Db, this.context) }));
  }
}
