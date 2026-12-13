import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { SourceFilter } from "../ports/read-models.js";

/** Pipeline status per source: counts by state, failures, pause, AI cost (AC-C6). Curator. */
export const pipelineStatus =
  (deps: Deps) =>
  async (input: { actor: Actor; filter: SourceFilter }) => {
    requireCurator(input.actor);
    return deps.reads.pipeline.pipelineStatus(input.filter);
  };
