import type { DomainEvent } from "../../ports/event-publisher.js";
import type { UnitOfWork, UnitOfWorkContext } from "../../ports/unit-of-work.js";
import { InMemoryTables } from "./in-memory-tables.js";
import { RecordingEventPublisher } from "./recording-event-publisher.js";

/**
 * In-memory UnitOfWork: no real transaction, but the same all-or-nothing result.
 * Work runs against a copy of the tables; events are buffered and reach `outbox`
 * only on commit.
 */
export class InMemoryUnitOfWork<Repos> implements UnitOfWork<Repos> {
  readonly outbox = new RecordingEventPublisher();

  constructor(
    readonly tables: InMemoryTables,
    private readonly buildRepos: (tables: InMemoryTables) => Repos,
  ) {}

  async run<T>(work: (ctx: UnitOfWorkContext<Repos>) => Promise<T>): Promise<T> {
    const tx = this.tables.copy();
    const buffered: DomainEvent[] = [];
    const result = await work({
      repos: this.buildRepos(tx),
      events: { publish: async (events) => void buffered.push(...events) },
    });
    this.tables.replaceWith(tx);
    await this.outbox.publish(buffered);
    return result;
  }

  /** Repositories over the committed state, for test setup and assertions. */
  get repos(): Repos {
    return this.buildRepos(this.tables);
  }
}
