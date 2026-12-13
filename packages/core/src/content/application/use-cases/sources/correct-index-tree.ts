import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import { commit, type Deps } from "../../deps.js";
import { type IndexNodeInput, toIndexNodes } from "./index-node-input.js";

export interface CorrectIndexTreeInput {
  actor: Actor;
  sourceDocumentId: string;
  nodes: IndexNodeInput[];
}

/** Changes nodes or ranges after confirmation; emits IndexTreeCorrected (placement re-runs, O7). Curator. */
export const correctIndexTree =
  (deps: Deps) =>
  async (input: CorrectIndexTreeInput): Promise<{ revision: number }> => {
    requireCurator(input.actor);
    return deps.uow.run(async (ctx) => {
      const tree = await ctx.repos.content.indexTrees.load(input.sourceDocumentId);
      tree.correct(toIndexNodes(input.nodes, deps.ids), actorRef(input.actor), deps.clock.now());
      await commit(ctx, ctx.repos.content.indexTrees, tree);
      return { revision: tree.revision };
    });
  };
