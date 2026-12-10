import { compareImportance, type ImportanceTier } from "../../domain/facts/importance.js";
import type { PositionType } from "../../domain/facts/value-objects/index.js";
import type { AnchorPreference } from "./anchor-preference.js";

export interface EffectiveImportance {
  anchorId: string;
  tier: ImportanceTier;
  weight: number;
}

/** What effectiveImportance needs to know about each live anchor of the fact inside the scope. */
export interface AnchorInScope {
  anchorId: string;
  positionType: PositionType;
  tier: ImportanceTier;
  weight: number;
}

/**
 * The importance of a fact within a scope, defined once for Content (generation defaults,
 * AC-C13) and Prep (prep plans): the strongest anchor in scope; with a preference, the strongest
 * anchor of a preferred type. Returns null when no anchor qualifies: the fact drops out.
 * Ties are broken by anchor ID so the result is deterministic.
 */
export function effectiveImportance(anchorsInScope: readonly AnchorInScope[], preference?: AnchorPreference): EffectiveImportance | null {
  const candidates = preference?.positionTypes.length
    ? anchorsInScope.filter((a) => preference.positionTypes.includes(a.positionType))
    : anchorsInScope;
  let best: AnchorInScope | undefined;
  for (const a of candidates) {
    if (!best) {
      best = a;
      continue;
    }
    const c = compareImportance(a, best);
    if (c > 0 || (c === 0 && a.anchorId < best.anchorId)) best = a;
  }
  return best ? { anchorId: best.anchorId, tier: best.tier, weight: best.weight } : null;
}
