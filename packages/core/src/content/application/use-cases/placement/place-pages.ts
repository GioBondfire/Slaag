import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import type { Deps } from "../../deps.js";
import { SYSTEM_REF } from "../../services/ai-dispatch.js";
import { placePageVersion } from "../../services/placement.js";

/**
 * Places every current page version of a source (and the anchors and open candidates on them) in
 * its confirmed index tree. Runs on IndexTreeConfirmed and IndexTreeCorrected; pages that arrive
 * later are placed as they are read. Event handler.
 */
export const placePages =
  (deps: Deps) =>
  async (input: { actor: Actor; sourceDocumentId: string }): Promise<{ placed: number; unplaced: number }> => {
    requireSystemOrCurator(input.actor);
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const tree = await r.indexTrees.find(input.sourceDocumentId);
      if (!tree?.isConfirmed) return { placed: 0, unplaced: 0 };
      let placed = 0;
      let unplaced = 0;
      for (const pv of await r.pageVersions.listCurrentBySource(input.sourceDocumentId)) {
        if (pv.printedPageNumber === null) continue;
        await placePageVersion(ctx, deps, tree, pv, SYSTEM_REF);
        if (pv.placement.status === "placed") placed++;
        else unplaced++;
      }
      return { placed, unplaced };
    });
  };
