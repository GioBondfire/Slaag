/** Provider cost in micro-US-dollars (integer), so sums never drift. */
export type MicroUsd = number;

export const usd = (dollars: number): MicroUsd => Math.round(dollars * 1_000_000);
export const toUsd = (micro: MicroUsd): number => micro / 1_000_000;
