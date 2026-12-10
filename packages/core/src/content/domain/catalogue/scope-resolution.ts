import type { FactRef } from "./fact-ref.js";

/** A part of a scope: an index node or a page range (R2). */
export type ScopePart = { kind: "index_node"; nodeId: string } | { kind: "page_range"; from: number; to: number };

/** Why nothing in a scope can be offered (R2); internal causes never leak (AC-E7b). */
export type UnavailableReason = "textbook_not_supported" | "not_licensed" | "nothing_available_yet";

/** What `resolveScope` answers (AC-C39, R2). Every missing part reads as "not available yet". */
export type ScopeResolution =
  | { status: "covered" | "partial"; facts: FactRef[]; coveredParts: ScopePart[]; missingParts: ScopePart[] }
  | { status: "unavailable"; reason: UnavailableReason; facts: []; coveredParts: []; missingParts: ScopePart[] };

/** Combines per-part results into a resolution. A part is covered when it has at least one live fact. */
export function scopeResolution(parts: { part: ScopePart; factIds: readonly string[] }[], facts: FactRef[]): ScopeResolution {
  const coveredParts = parts.filter((p) => p.factIds.length > 0).map((p) => p.part);
  const missingParts = parts.filter((p) => p.factIds.length === 0).map((p) => p.part);
  if (facts.length === 0) return { status: "unavailable", reason: "nothing_available_yet", facts: [], coveredParts: [], missingParts };
  return { status: missingParts.length === 0 ? "covered" : "partial", facts, coveredParts, missingParts };
}

export function unavailable(reason: UnavailableReason, parts: ScopePart[]): ScopeResolution {
  return { status: "unavailable", reason, facts: [], coveredParts: [], missingParts: parts };
}
