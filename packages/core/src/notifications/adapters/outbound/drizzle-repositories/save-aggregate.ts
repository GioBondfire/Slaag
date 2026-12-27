import { ConcurrencyConflict } from "../../../../shared/kernel/errors.js";

/** Marks an aggregate saved if its row was written: only the revision that was loaded may be replaced. */
export async function saved(kind: string, aggregate: { id: string; storedRevision: number; markSaved(r: number): void }, rows: PromiseLike<unknown[]>): Promise<void> {
  if ((await rows).length === 0) throw new ConcurrencyConflict(kind, aggregate.id, aggregate.storedRevision, undefined);
  aggregate.markSaved(aggregate.storedRevision + 1);
}
