import { invariant } from "../../../shared/kernel/errors.js";
import type { ImportanceSignal } from "./value-objects/index.js";

export const IMPORTANCE_TIERS = ["core", "supporting", "peripheral"] as const;
export type ImportanceTier = (typeof IMPORTANCE_TIERS)[number];

/** Tier plus a weight within the tier (0–100) for fine ranking (AC-C25). */
export interface Importance {
  tier: ImportanceTier;
  weight: number;
  signal?: ImportanceSignal;
}

const TIER_RANK: Record<ImportanceTier, number> = { core: 3, supporting: 2, peripheral: 1 };

export function assertImportance(i: Importance): void {
  invariant(IMPORTANCE_TIERS.includes(i.tier), "error.importance.tier", { tier: i.tier });
  invariant(Number.isFinite(i.weight) && i.weight >= 0 && i.weight <= 100, "error.importance.weight", { weight: i.weight });
}

/** Positive when a is stronger than b: tier first, then weight. */
export function compareImportance(a: Pick<Importance, "tier" | "weight">, b: Pick<Importance, "tier" | "weight">): number {
  return TIER_RANK[a.tier] - TIER_RANK[b.tier] || a.weight - b.weight;
}
