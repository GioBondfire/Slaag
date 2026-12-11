/**
 * Maps over items one at a time. Use it instead of `Promise.all` for work on one transaction:
 * a unit of work holds a single database client, and overlapping queries on one client are
 * deprecated in pg 8 and refused in pg 9.
 */
export async function inSequence<T, R>(items: readonly T[], fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (const [i, item] of items.entries()) out.push(await fn(item, i));
  return out;
}
