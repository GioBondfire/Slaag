import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { AiTaskKind } from "../../domain/ingestion/ai-routing-table.js";

/** Per task kind and route: eval scores, shadow agreement, cost. Curator. */
export const providerComparison =
  (deps: Deps) =>
  async (input: { actor: Actor; kind?: AiTaskKind }) => {
    requireCurator(input.actor);
    return deps.reads.providerComparison.comparison(input.kind);
  };
