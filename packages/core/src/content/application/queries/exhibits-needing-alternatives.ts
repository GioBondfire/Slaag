import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { SourceFilter } from "../ports/read-models.js";

/** Closed-source exhibits on live facts without an approved open alternative. Curator. */
export const exhibitsNeedingAlternatives =
  (deps: Deps) =>
  async (input: { actor: Actor; filter: SourceFilter }) => {
    requireCurator(input.actor);
    return deps.reads.exhibits.needingAlternatives(input.filter);
  };
