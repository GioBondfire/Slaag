import { InMemoryUnitOfWork } from "../../../../shared/adapters/fakes/in-memory-unit-of-work.js";
import type { UnitOfWorkContext } from "../../../../shared/ports/unit-of-work.js";

/** The in-memory unit of work, one run at a time: what the row locks give on PostgreSQL. */
export class SerialUnitOfWork<Repos> extends InMemoryUnitOfWork<Repos> {
  private last: Promise<unknown> = Promise.resolve();

  override run<T>(work: (ctx: UnitOfWorkContext<Repos>) => Promise<T>): Promise<T> {
    const mine = this.last.then(() => super.run(work));
    this.last = mine.catch(() => undefined);
    return mine;
  }
}
