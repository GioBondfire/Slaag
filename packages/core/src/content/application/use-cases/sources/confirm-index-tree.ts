import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import { IndexTree } from "../../../domain/sources/index-tree.js";
import { commit, type Deps } from "../../deps.js";
import { type IndexNodeInput, toIndexNodes } from "./index-node-input.js";

export interface ConfirmIndexTreeInput {
  actor: Actor;
  sourceDocumentId: string;
  /** The tree as confirmed (the proposal, possibly corrected). Nodes without an ID are new. */
  nodes: IndexNodeInput[];
}

/** A person confirms the tree once; emits IndexTreeConfirmed, which triggers PlacePages. Curator. */
export const confirmIndexTree =
  (deps: Deps) =>
  async (input: ConfirmIndexTreeInput): Promise<{ revision: number }> => {
    requireCurator(input.actor);
    return deps.uow.run(async (ctx) => {
      await ctx.repos.content.sourceDocuments.load(input.sourceDocumentId);
      const tree = (await ctx.repos.content.indexTrees.find(input.sourceDocumentId)) ?? IndexTree.empty(input.sourceDocumentId);
      tree.confirm(toIndexNodes(input.nodes, deps.ids), actorRef(input.actor), deps.clock.now());
      await commit(ctx, ctx.repos.content.indexTrees, tree);
      return { revision: tree.revision };
    });
  };
