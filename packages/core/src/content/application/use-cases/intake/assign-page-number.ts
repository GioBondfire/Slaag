import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import { commit, type Deps } from "../../deps.js";
import { attachToPage } from "../../services/page-attachment.js";
import { placePageVersion } from "../../services/placement.js";
import { actorRef } from "../../../../shared/kernel/actor.js";

/**
 * A curator assigns the printed page number reading couldn't detect (AC-C4). The page version is
 * attached to its Page (superseding an older version) and placed if the index tree is confirmed.
 */
export const assignPageNumber =
  (deps: Deps) =>
  async (input: { actor: Actor; pageVersionId: string; pageNumber: number }): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const pv = await r.pageVersions.load(input.pageVersionId);
      pv.assignPageNumber(input.pageNumber);
      await commit(ctx, r.pageVersions, pv);
      await attachToPage(ctx, deps, pv);
      const tree = await r.indexTrees.find(pv.sourceDocumentId);
      if (tree) await placePageVersion(ctx, deps, tree, pv, actorRef(input.actor));
    });
  };
