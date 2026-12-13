import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { SourceFilter } from "../ports/read-models.js";

/** Measured spot-check error rates per source and item kind (AC-C34). Curator. */
export const spotCheckErrorRates =
  (deps: Deps) =>
  async (input: { actor: Actor; filter: SourceFilter }) => {
    requireCurator(input.actor);
    return deps.reads.spotChecks.errorRates(input.filter);
  };
