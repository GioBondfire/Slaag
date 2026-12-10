/** Randomness as a port so samples (review batches, spot checks) are testable. Returns [0, 1). */
export interface RandomSource {
  next(): number;
}

export const mathRandom: RandomSource = { next: () => Math.random() };

/** Picks `count` distinct items. */
export function sample<T>(items: readonly T[], count: number, random: RandomSource): T[] {
  const pool = [...items];
  const picked: T[] = [];
  while (picked.length < count && pool.length > 0) {
    const i = Math.floor(random.next() * pool.length);
    picked.push(pool.splice(i, 1)[0] as T);
  }
  return picked;
}
