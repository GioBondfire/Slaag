import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { ReviewQueueKind } from "../ports/read-models.js";
import type { SourceFilter } from "../ports/read-models.js";

/** A review queue (candidates, fact cores, anchors, links, questions, samples, reports, spot checks). Curator. */
export const reviewQueue =
  (deps: Deps) =>
  async (input: { actor: Actor; kind: ReviewQueueKind; filter: SourceFilter }) => {
    requireCurator(input.actor);
    return deps.reads.reviewQueues.queue(input.kind, input.filter);
  };
