import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import type { Openness } from "../../../domain/sources/openness.js";
import { commit, type Deps } from "../../deps.js";
import { recalculate } from "../../services/catalogue-recalculation.js";

export interface SetSourceOpennessInput {
  actor: Actor;
  sourceDocumentId: string;
  openness: Openness;
}

/**
 * Marks a source open or closed. Exhibit visibility depends on it, so questions showing this
 * source's exhibits are recalculated in the catalogue in the same transaction. Curator.
 */
export const setSourceOpenness =
  (deps: Deps) =>
  async (input: SetSourceOpennessInput): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const doc = await ctx.repos.content.sourceDocuments.load(input.sourceDocumentId);
      doc.setOpenness(input.openness);
      await commit(ctx, ctx.repos.content.sourceDocuments, doc);
      const pageVersions = await ctx.repos.content.pageVersions.listCurrentBySource(doc.id);
      for (const pv of pageVersions) {
        for (const ex of await ctx.repos.content.exhibits.listByPageVersion(pv.id)) await recalculate(ctx, deps, "exhibit_alternative", ex.id);
      }
    });
  };
