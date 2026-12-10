import type { EventPublisher } from "./event-publisher.js";

export interface UnitOfWorkContext<Repos> {
  readonly repos: Repos;
  readonly events: EventPublisher;
}

/**
 * Unit of Work: everything one operation changes is committed together or rolled back together.
 * `run(work)` hands `work` repositories and an event publisher bound to one transaction;
 * it commits when `work` resolves and rolls back if it throws (the error is rethrown).
 */
export interface UnitOfWork<Repos> {
  run<T>(work: (ctx: UnitOfWorkContext<Repos>) => Promise<T>): Promise<T>;
}
