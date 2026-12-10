/** Branded string IDs: a FactId is never accepted where an AnchorId is expected. */
export type Id<Brand extends string> = string & { readonly __brand: Brand };

export const asId = <Brand extends string>(value: string): Id<Brand> => value as Id<Brand>;

/** Generates new IDs. The real one uses UUIDv7-like random UUIDs; tests use a sequence. */
export interface IdGenerator {
  next(prefix: string): string;
}

export const randomIds: IdGenerator = {
  next: (prefix) => `${prefix}_${crypto.randomUUID()}`,
};

export function sequentialIds(): IdGenerator {
  const counters = new Map<string, number>();
  return {
    next(prefix) {
      const n = (counters.get(prefix) ?? 0) + 1;
      counters.set(prefix, n);
      return `${prefix}_${n}`;
    },
  };
}
