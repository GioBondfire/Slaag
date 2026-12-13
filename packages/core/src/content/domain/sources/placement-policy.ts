import type { IndexNode, IndexTree } from "./index-tree.js";

export type PlacementResult = { placed: true; nodeId: string } | { placed: false; reason: "outside_every_range" | "ambiguous" | "no_page_number" };

const norm = (s: string) => s.toLocaleLowerCase("af").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function headingMatches(heading: string, node: IndexNode): boolean {
  const h = norm(heading);
  const t = norm(node.title);
  return h.length > 0 && (h === t || h.includes(t) || t.includes(h));
}

/**
 * Page → index node from the tree's page ranges; anchor → node, splitting a page at headings
 * captured during reading when a subtopic changes mid-page. An anchor spanning two pages goes by
 * its start. Unclear cases (no heading to split on, an anchor between nodes) and pages outside
 * every range go to the curator's "unplaced" queue.
 */
export const PlacementPolicy = {
  placePage(tree: IndexTree, pageNumber: number | null): string[] {
    if (pageNumber === null) return [];
    return tree.nodesForPage(pageNumber).map((n) => n.id);
  },

  placeAnchor(
    tree: IndexTree,
    anchor: { startPageNumber: number | null; regionY: number },
    pageHeadings: readonly { text: string; y: number }[],
  ): PlacementResult {
    if (anchor.startPageNumber === null) return { placed: false, reason: "no_page_number" };
    const candidates = tree.nodesForPage(anchor.startPageNumber);
    const [only] = candidates;
    if (candidates.length === 0 || !only) return { placed: false, reason: "outside_every_range" };
    if (candidates.length === 1) return { placed: true, nodeId: only.id };

    // Several subtopics share this page: split it at the headings that start them.
    const marks = pageHeadings
      .map((h) => ({ y: h.y, node: candidates.find((c) => headingMatches(h.text, c)) }))
      .filter((m): m is { y: number; node: IndexNode } => m.node !== undefined)
      .sort((a, b) => a.y - b.y);
    if (marks.length === 0) return { placed: false, reason: "ambiguous" };
    const above = marks.filter((m) => m.y <= anchor.regionY).pop();
    if (above) return { placed: true, nodeId: above.node.id };
    // Above the first heading on the page: the anchor belongs to the node before that heading's node.
    const first = marks[0];
    const idx = first ? candidates.indexOf(first.node) : -1;
    const previous = idx > 0 ? candidates[idx - 1] : undefined;
    return previous ? { placed: true, nodeId: previous.id } : { placed: false, reason: "ambiguous" };
  },
};
