import { ConcurrencyConflict, NotFound } from "../../kernel/errors.js";

export interface StoredRow<S> {
  revision: number;
  state: S;
}

/**
 * The in-memory "database" behind every fake repository: one map per table.
 * A unit of work copies it, works on the copy and swaps it in on commit, so a
 * thrown error rolls back exactly like a real transaction would.
 */
export class InMemoryTables {
  constructor(private tables = new Map<string, Map<string, StoredRow<unknown>>>()) {}

  table<S>(name: string): Map<string, StoredRow<S>> {
    let t = this.tables.get(name);
    if (!t) {
      t = new Map();
      this.tables.set(name, t);
    }
    return t as Map<string, StoredRow<S>>;
  }

  copy(): InMemoryTables {
    return new InMemoryTables(structuredClone(this.tables));
  }

  replaceWith(other: InMemoryTables): void {
    this.tables = other.tables;
  }
}

/** An aggregate as fake repositories see it: snapshot + revision in, restore out. */
export interface Persistable<S extends { id: string }> {
  readonly id: string;
  readonly storedRevision: number;
  snapshot(): S;
  markSaved(revision: number): void;
}

/**
 * A generic in-memory aggregate table with the same optimistic version check as the
 * Drizzle repositories: saving an aggregate loaded at revision r succeeds only if the
 * stored revision is still r (0 = must not exist yet).
 */
export class InMemoryAggregateTable<S extends { id: string }, A extends Persistable<S>> {
  constructor(
    private readonly tables: InMemoryTables,
    private readonly name: string,
    private readonly restore: (state: S, revision: number) => A,
  ) {}

  private get rows() {
    return this.tables.table<S>(this.name);
  }

  async find(id: string): Promise<A | undefined> {
    const row = this.rows.get(id);
    return row ? this.restore(structuredClone(row.state), row.revision) : undefined;
  }

  async load(id: string): Promise<A> {
    const found = await this.find(id);
    if (!found) throw new NotFound(this.name, id);
    return found;
  }

  async save(aggregate: A): Promise<void> {
    const current = this.rows.get(aggregate.id)?.revision ?? 0;
    if (current !== aggregate.storedRevision) {
      throw new ConcurrencyConflict(this.name, aggregate.id, aggregate.storedRevision, current);
    }
    const next = current + 1;
    this.rows.set(aggregate.id, { revision: next, state: aggregate.snapshot() });
    aggregate.markSaved(next);
  }

  async filter(predicate: (state: S) => boolean): Promise<A[]> {
    const out: A[] = [];
    for (const row of this.rows.values()) {
      if (predicate(row.state)) out.push(this.restore(structuredClone(row.state), row.revision));
    }
    return out;
  }

  /** Raw states, for fake read models. */
  states(): S[] {
    return [...this.rows.values()].map((r) => r.state);
  }
}
