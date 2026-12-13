import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { SourceFilter } from "../ports/read-models.js";

/** Generation run log (AC-C17). Curator. */
export const generationRunLog =
  (deps: Deps) =>
  async (input: { actor: Actor; filter: SourceFilter }) => {
    requireCurator(input.actor);
    return deps.reads.runLog.runs(input.filter);
  };
