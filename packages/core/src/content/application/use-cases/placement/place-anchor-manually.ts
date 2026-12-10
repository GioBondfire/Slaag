import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant, NotFound } from "../../../../shared/kernel/errors.js";
import { commit, type Deps } from "../../deps.js";

/**
 * A curator places an anchor or an open candidate that automatic placement could not (other
 * editions, ambiguous mid-page splits). The node's standard references come with it unless the
 * anchor overrides them. Curator.
 */
export const placeAnchorManually =
  (deps: Deps) =>
  async (input: { actor: Actor; target: { kind: "anchor" | "candidate"; id: string }; indexNodeId: string }): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      if (input.target.kind === "anchor") {
        const anchor = await r.anchors.load(input.target.id);
        const tree = await r.indexTrees.load(anchor.sourceDocumentId);
        const node = tree.node(input.indexNodeId);
        if (!node) throw new NotFound("index_node", input.indexNodeId);
        anchor.place(node.id, node.standardRefs, actorRef(input.actor), deps.clock.now());
        await commit(ctx, r.anchors, anchor);
      } else {
        const candidate = await r.factCandidates.load(input.target.id);
        invariant(!candidate.isResolved, "error.candidate.already_resolved");
        const tree = await r.indexTrees.load(candidate.sourceDocumentId);
        const node = tree.node(input.indexNodeId);
        if (!node) throw new NotFound("index_node", input.indexNodeId);
        candidate.place(node.id, node.standardRefs);
        await commit(ctx, r.factCandidates, candidate);
      }
    });
  };
