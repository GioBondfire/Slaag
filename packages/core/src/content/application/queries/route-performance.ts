import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { AiTaskKind } from "../../domain/ai-work/ai-routing-table.js";

/** Production signals per task kind and route, for people to judge a route (R14). Curator. */
export const routePerformance =
  (deps: Deps) =>
  async (input: { actor: Actor; kind?: AiTaskKind }) => {
    requireCurator(input.actor);
    return deps.reads.routePerformance.performance(input.kind);
  };
