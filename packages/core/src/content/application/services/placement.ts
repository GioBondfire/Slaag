import type { ActorRef } from "../../../shared/kernel/actor.js";
import type { IndexTree } from "../../domain/sources/index-tree.js";
import type { PageVersion } from "../../domain/sources/page-version.js";
import { PlacementPolicy } from "../../domain/sources/placement-policy.js";
import { Textbook } from "../../domain/sources/textbook.js";
import { type Ctx, commit, type Deps } from "../deps.js";

/**
 * Places one page version and the anchors and open candidates on it in a confirmed index tree.
 * Page ranges refer to the main edition, so pages of other editions stay unplaced for a curator
 * (CONTENT-IMPLEMENTATION.md). Anchor placement versions are auto-approved.
 */
export async function placePageVersion(ctx: Ctx, deps: Deps, tree: IndexTree, pv: PageVersion, by: ActorRef): Promise<void> {
  if (!tree.isConfirmed || !pv.acceptsResults) return;
  const r = ctx.repos.content;
  const at = deps.clock.now();
  const mainEdition = Textbook.isMainEdition(pv.editionLabel);
  pv.recordPlacement(mainEdition ? PlacementPolicy.placePage(tree, pv.printedPageNumber) : []);
  await commit(ctx, r.pageVersions, pv);
  const headings = pv.headings();
  const nodeRefs = (nodeId: string) => tree.node(nodeId)?.standardRefs ?? [];

  for (const anchor of await r.anchors.listByPageVersion(pv.id)) {
    const content = anchor.item.openDraft?.content ?? anchor.liveContent;
    if (!content || content.pageVersionIds[0] !== pv.id || anchor.item.isRetired) continue;
    const result = mainEdition
      ? PlacementPolicy.placeAnchor(tree, { startPageNumber: content.pageNumbers[0] ?? pv.printedPageNumber, regionY: content.region.y }, headings)
      : ({ placed: false, reason: "ambiguous" } as const);
    if (result.placed) {
      anchor.place(result.nodeId, nodeRefs(result.nodeId), by, at);
      await commit(ctx, r.anchors, anchor);
    }
  }
  for (const candidate of await r.factCandidates.listByPageVersion(pv.id)) {
    if (candidate.isResolved) continue;
    const result = mainEdition
      ? PlacementPolicy.placeAnchor(tree, { startPageNumber: pv.printedPageNumber, regionY: candidate.anchor.region.y }, headings)
      : ({ placed: false, reason: "ambiguous" } as const);
    if (result.placed) {
      candidate.place(result.nodeId, nodeRefs(result.nodeId));
      await commit(ctx, r.factCandidates, candidate);
    }
  }
}
