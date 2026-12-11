import { and as andOrUndefined, eq, type SQL, sql } from "@slaag/db/orm";
import type { PgColumn, PgTable } from "@slaag/db/orm-pg";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { ActorRef } from "../../../../shared/kernel/actor.js";
import { ConcurrencyConflict, NotFound } from "../../../../shared/kernel/errors.js";
import type { Repository } from "../../../application/ports/repositories.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";

export const actorText = (a: ActorRef): string => (a.kind === "system" ? `system:${a.process}` : `${a.kind}:${a.userId}`);
export function actorRefOf(s: string): ActorRef {
  const i = s.indexOf(":");
  const kind = s.slice(0, i);
  const rest = s.slice(i + 1);
  return kind === "system" ? { kind: "system", process: rest } : { kind: kind as "staff" | "customer", userId: rest };
}
export const opt = <T, R>(v: T | null | undefined, f: (v: T) => R): R | null => (v === null || v === undefined ? null : f(v));
/** Removes undefined-valued keys (optional properties stay absent, as in the domain state). */
export function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as T;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/**
 * JSONB values come back with dates as ISO strings. Revives them (only inside JSON values: objects
 * and arrays of objects), so AI records and snapshots round-trip with Date fields intact.
 */
export function reviveJson(v: unknown): unknown {
  if (typeof v === "string") return ISO_DATE.test(v) ? new Date(v) : v;
  if (Array.isArray(v)) return v.map(reviveJson);
  if (v && typeof v === "object" && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, reviveJson(x)]));
  return v;
}
function reviveRow(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k, v && typeof v === "object" && !(v instanceof Date) && !(Array.isArray(v) && v.every((x) => typeof x !== "object")) ? reviveJson(v) : v]),
  );
}

interface Persistable<S> {
  readonly id: string;
  readonly storedRevision: number;
  snapshot(): S;
  markSaved(revision: number): void;
}

/**
 * Optimistic save of an aggregate's root row: insert at revision 1 when new (a duplicate key is a
 * conflict), otherwise update only if the stored revision is still the one loaded.
 */
export async function saveRoot(
  db: Db,
  // biome-ignore lint: any table with a revision column
  table: PgTable & { revision: PgColumn<any> },
  where: SQL,
  row: Record<string, unknown>,
  aggregate: { id: string; storedRevision: number },
  name: string,
): Promise<number> {
  const expected = aggregate.storedRevision;
  const next = expected + 1;
  if (expected === 0) {
    // biome-ignore lint: generic insert
    const res = await db.insert(table).values({ ...row, revision: next } as any).onConflictDoNothing().returning({ r: table.revision });
    if (res.length === 0) throw new ConcurrencyConflict(name, aggregate.id, expected, -1);
  } else {
    const res = await db
      .update(table)
      // biome-ignore lint: generic update
      .set({ ...row, revision: next } as any)
      .where(and(where, eq(table.revision, expected)))
      .returning({ r: table.revision });
    if (res.length === 0) throw new ConcurrencyConflict(name, aggregate.id, expected, -1);
  }
  return next;
}

/**
 * A repository for an aggregate whose state lives in one root row plus optional child rows.
 * `load` reads the root and children; `save` writes the root optimistically, then replaces the
 * children (first pass: delete + insert, see CONTENT-IMPLEMENTATION.md).
 */
export function rootRepository<S, A extends Persistable<S>>(spec: {
  db: Db;
  name: string;
  // biome-ignore lint: any table with a revision column
  table: PgTable & { revision: PgColumn<any> };
  whereId: (id: string) => SQL;
  idOf: (row: Record<string, unknown>) => string;
  toRow: (s: S) => Record<string, unknown>;
  fromRow: (row: Record<string, unknown>, children: Record<string, unknown[]>) => S;
  restore: (s: S, revision: number) => A;
  children?: {
    name: string;
    // biome-ignore lint: any child table
    table: PgTable;
    whereParent: (id: string) => SQL;
    toRows: (s: S) => Record<string, unknown>[];
    orderBy?: SQL;
  }[];
}): Repository<A> & { findWhere(where: SQL): Promise<A[]> } {
  const { db } = spec;
  async function hydrate(row: Record<string, unknown>, id: string): Promise<A> {
    const children: Record<string, unknown[]> = {};
    for (const c of spec.children ?? []) {
      const q = db.select().from(c.table).where(c.whereParent(id));
      children[c.name] = ((await (c.orderBy ? q.orderBy(c.orderBy) : q)) as Record<string, unknown>[]).map(reviveRow);
    }
    return spec.restore(spec.fromRow(reviveRow(row), children), row.revision as number);
  }
  const find = async (id: string) => {
    const [row] = await db.select().from(spec.table).where(spec.whereId(id)).limit(1);
    return row ? hydrate(row as Record<string, unknown>, id) : undefined;
  };
  return {
    find,
    async load(id) {
      const a = await find(id);
      if (!a) throw new NotFound(spec.name, id);
      return a;
    },
    async save(aggregate) {
      const s = aggregate.snapshot();
      const next = await saveRoot(db, spec.table, spec.whereId(aggregate.id), spec.toRow(s), aggregate, spec.name);
      for (const c of spec.children ?? []) {
        await db.delete(c.table).where(c.whereParent(aggregate.id));
        const rows = c.toRows(s);
        // biome-ignore lint: generic insert
        if (rows.length > 0) await db.insert(c.table).values(rows as any);
      }
      aggregate.markSaved(next);
    },
    async findWhere(where) {
      const rows = (await db.select().from(spec.table).where(where)) as Record<string, unknown>[];
      return inSequence(rows, (r) => hydrate(r, spec.idOf(r)));
    },
  };
}

/** `and` of at least one condition (never undefined). */
export const and = (...conds: (SQL | undefined)[]): SQL => andOrUndefined(...conds) as SQL;

export { eq, sql };
