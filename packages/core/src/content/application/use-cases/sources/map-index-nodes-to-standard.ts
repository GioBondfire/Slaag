import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import type { StandardNodeRef } from "../../../domain/facts/value-objects/index.js";
import { commit, type Deps } from "../../deps.js";

export interface MapIndexNodesToStandardInput {
  actor: Actor;
  sourceDocumentId: string;
  /** Index node ID → standard nodes (possibly in several standards). */
  mapping: Record<string, StandardNodeRef[]>;
}

/**
 * Maps a textbook's index nodes to standard nodes at each standard's mapping depth (AI-proposed,
 * curator-confirmed). Anchors inherit the references through placement unless overridden. Curator.
 */
export const mapIndexNodesToStandard =
  (deps: Deps) =>
  async (input: MapIndexNodesToStandardInput): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      for (const refs of Object.values(input.mapping)) {
        for (const ref of refs) {
          const standard = await r.standards.load(ref.standardId);
          const node = await r.standardNodes.load(ref.nodeId);
          invariant(node.standardId === standard.id, "error.standard_mapping.node_not_in_standard", { ...ref });
          invariant(node.level === standard.mappingDepth, "error.standard_mapping.wrong_depth", { ...ref, depth: standard.mappingDepth });
        }
      }
      const tree = await r.indexTrees.load(input.sourceDocumentId);
      tree.mapToStandard(input.mapping, actorRef(input.actor), deps.clock.now());
      await commit(ctx, r.indexTrees, tree);
    });
  };
