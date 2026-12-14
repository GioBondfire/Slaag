import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { AiProviderHold } from "../ports/content-ai.js";

/** AI providers holding work (credit ran out, key refused): the pipeline waits until resumed. Curator. */
export const aiProviderHolds =
  (deps: Deps) =>
  async (input: { actor: Actor }): Promise<AiProviderHold[]> => {
    requireCurator(input.actor);
    return deps.ai.holds();
  };
