import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { SourceFilter } from "../ports/read-models.js";

/** Coverage per source (AC-C31). Curator. */
export const coverage =
  (deps: Deps) =>
  async (input: { actor: Actor; filter: SourceFilter }) => {
    requireCurator(input.actor);
    return deps.reads.coverage.coverage(input.filter);
  };
