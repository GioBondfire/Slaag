import { ContentSettings } from "../content-settings.js";

export interface ShortlistEntry {
  factId: string;
  /** Set when the entry is an anchor on the superseded page version (re-anchoring). */
  anchorId?: string;
  statement: string;
  keyTerms: string[];
}

/**
 * The shortlist a candidate is compared against (no vector index, O3): the superseded page
 * version's anchors first, then facts in the same language and subject mapped to the same
 * standard node at the mapping depth, trimmed by key-term text search when large.
 */
export const ReconciliationOrder = {
  shortlist(
    candidate: { keyTerms: string[]; statement: string },
    oldPageAnchors: readonly ShortlistEntry[],
    sameStandardNodeFacts: readonly ShortlistEntry[],
    limit: number = ContentSettings.reconciliation.shortlistLimit,
  ): ShortlistEntry[] {
    const seen = new Set(oldPageAnchors.map((a) => a.factId));
    let rest = sameStandardNodeFacts.filter((f) => !seen.has(f.factId));
    const room = Math.max(0, limit - oldPageAnchors.length);
    if (rest.length > room) {
      const terms = new Set([...candidate.keyTerms, ...words(candidate.statement)].map(normalise));
      rest = rest
        .map((f) => ({ f, score: [...f.keyTerms, ...words(f.statement)].map(normalise).filter((t) => terms.has(t)).length }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.f.factId.localeCompare(b.f.factId))
        .slice(0, room)
        .map((x) => x.f);
    }
    return [...oldPageAnchors, ...rest];
  },
};

const normalise = (s: string) => s.toLocaleLowerCase("af").trim();
const words = (s: string) => s.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3);
