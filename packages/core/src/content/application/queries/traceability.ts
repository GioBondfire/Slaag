import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";

/** Question → anchors → page versions → uploads → source (AC-C11). Curator. */
export const traceability =
  (deps: Deps) =>
  async (input: { actor: Actor; questionId: string }) => {
    requireCurator(input.actor);
    return deps.reads.traceability.trace(input.questionId);
  };
