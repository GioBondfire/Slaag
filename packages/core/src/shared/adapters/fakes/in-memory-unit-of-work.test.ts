import { describe, expect, it } from "vitest";
import { AggregateRoot } from "../../kernel/aggregate.js";
import { ConcurrencyConflict } from "../../kernel/errors.js";
import { InMemoryAggregateTable, InMemoryTables } from "./in-memory-tables.js";
import { InMemoryUnitOfWork } from "./in-memory-unit-of-work.js";

class Counter extends AggregateRoot<{ id: string; n: number }> {
  static create(id: string) {
    return new Counter({ id, n: 0 }, 0);
  }
  static restore(s: { id: string; n: number }, r: number) {
    return new Counter(s, r);
  }
  inc(at: Date) {
    this.state.n++;
    this.raise({ type: "Incremented", occurredAt: at, payload: { id: this.id } });
  }
  get n() {
    return this.state.n;
  }
}

const build = (t: InMemoryTables) => ({ counters: new InMemoryAggregateTable(t, "counters", Counter.restore) });

describe("InMemoryUnitOfWork", () => {
  it("commits state and events together", async () => {
    const uow = new InMemoryUnitOfWork(new InMemoryTables(), build);
    await uow.run(async ({ repos, events }) => {
      const c = Counter.create("c1");
      c.inc(new Date());
      await repos.counters.save(c);
      await events.publish(c.pullEvents());
    });
    expect((await uow.repos.counters.load("c1")).n).toBe(1);
    expect(uow.outbox.types()).toEqual(["Incremented"]);
  });

  it("rolls back state and events when work throws", async () => {
    const uow = new InMemoryUnitOfWork(new InMemoryTables(), build);
    await expect(
      uow.run(async ({ repos, events }) => {
        const c = Counter.create("c1");
        c.inc(new Date());
        await repos.counters.save(c);
        await events.publish(c.pullEvents());
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await uow.repos.counters.find("c1")).toBeUndefined();
    expect(uow.outbox.delivered).toHaveLength(0);
  });

  it("refuses a stale save (optimistic version check)", async () => {
    const uow = new InMemoryUnitOfWork(new InMemoryTables(), build);
    await uow.repos.counters.save(Counter.create("c1"));
    const a = await uow.repos.counters.load("c1");
    const b = await uow.repos.counters.load("c1");
    a.inc(new Date());
    await uow.repos.counters.save(a);
    b.inc(new Date());
    await expect(uow.repos.counters.save(b)).rejects.toBeInstanceOf(ConcurrencyConflict);
  });
});
