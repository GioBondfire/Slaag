import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";

/** Sources a brand offers (AC-C33). Curator. */
export const brandContent =
  (deps: Deps) =>
  async (input: { actor: Actor; brandId: string }) => {
    requireCurator(input.actor);
    return deps.reads.brandContent.licensedSources(input.brandId);
  };
