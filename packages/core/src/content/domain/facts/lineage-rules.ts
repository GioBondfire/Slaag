import { invariant } from "../../../shared/kernel/errors.js";
import type { FactLink } from "./fact-link-set.js";

/**
 * Merge and split rules (ARCHITECTURE.md › facts, anchors and lineage):
 * Merge: the new fact takes every anchor and every link of the merged facts, re-pointed to its
 * new ID; links between the merged facts are dropped. Split: the curator assigns each anchor and
 * each outgoing link to one of the new facts.
 */
export const LineageRules = {
  /** Outgoing links of the merged fact: union of all merged facts' links, minus links among them. */
  mergedLinks(mergedFactIds: readonly string[], linkSets: readonly FactLink[][]): FactLink[] {
    const merged = new Set(mergedFactIds);
    return dedupe(linkSets.flat().filter((l) => !merged.has(l.targetFactId)));
  },

  /** Re-points another fact's links from retired facts to their replacement; drops self links. */
  repointLinks(ownerFactId: string, links: readonly FactLink[], retarget: ReadonlyMap<string, string>): FactLink[] {
    return dedupe(
      links
        .map((l) => ({ ...l, targetFactId: retarget.get(l.targetFactId) ?? l.targetFactId }))
        .filter((l) => l.targetFactId !== ownerFactId),
    );
  },

  /** Whether any link targets one of the given facts. */
  pointsAt(links: readonly FactLink[], factIds: ReadonlySet<string>): boolean {
    return links.some((l) => factIds.has(l.targetFactId));
  },

  /**
   * Checks a split assignment: every anchor of the old fact goes to exactly one new fact
   * (by index), every new fact gets at least one anchor, and every outgoing link goes to one new fact.
   */
  assertSplitAssignment(
    oldAnchorIds: readonly string[],
    oldLinks: readonly FactLink[],
    parts: readonly { anchorIds: string[]; links: FactLink[] }[],
  ): void {
    invariant(parts.length >= 2, "error.split.needs_two_parts");
    const assigned = parts.flatMap((p) => p.anchorIds);
    invariant(new Set(assigned).size === assigned.length, "error.split.anchor_assigned_twice");
    invariant(
      assigned.length === oldAnchorIds.length && oldAnchorIds.every((a) => assigned.includes(a)),
      "error.split.every_anchor_assigned",
    );
    invariant(
      parts.every((p) => p.anchorIds.length > 0),
      "error.split.part_without_anchor",
    );
    const key = (l: FactLink) => `${l.type}:${l.targetFactId}`;
    const assignedLinks = parts.flatMap((p) => p.links.map(key));
    invariant(new Set(assignedLinks).size === assignedLinks.length, "error.split.link_assigned_twice");
    invariant(
      oldLinks.every((l) => assignedLinks.includes(key(l))) && assignedLinks.length === oldLinks.length,
      "error.split.every_link_assigned",
    );
  },
};

function dedupe(links: FactLink[]): FactLink[] {
  const seen = new Map<string, FactLink>();
  for (const l of links) {
    const k = `${l.type}:${l.targetFactId}`;
    if (!seen.has(k)) seen.set(k, l);
  }
  return [...seen.values()];
}
