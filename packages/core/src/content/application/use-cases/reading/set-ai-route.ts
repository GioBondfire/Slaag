import { type Actor, actorRef, requireAdministrator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import type { AiTaskKind } from "../../../domain/ingestion/ai-routing-table.js";
import { AiRoutingTable } from "../../../domain/ingestion/ai-routing-table.js";
import type { AiRoute } from "../../../domain/ingestion/provenance.js";
import { commit, type Deps } from "../../deps.js";

async function passingRun(deps: Deps, kind: AiTaskKind, route: AiRoute): Promise<string> {
  const run = await deps.evalRuns.passingRun(kind, route);
  invariant(run !== null, "error.ai_routing.no_passing_eval_run", { kind });
  return run;
}

/** Changes a task kind's champion route; requires a passing evaluation run for it. Administrator. */
export const setAiRoute =
  (deps: Deps) =>
  async (input: { actor: Actor; kind: AiTaskKind; route: AiRoute }): Promise<void> => {
    requireAdministrator(input.actor);
    const evalRunId = await passingRun(deps, input.kind, input.route);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const table = (await r.aiRoutingTable.find(AiRoutingTable.ID)) ?? AiRoutingTable.seed({}, actorRef(input.actor), deps.clock.now());
      table.setRoute(input.kind, input.route, evalRunId, actorRef(input.actor), deps.clock.now());
      await commit(ctx, r.aiRoutingTable, table);
    });
  };

/** Sets (or clears, with null) a task kind's shadow route and sample rate. Administrator. */
export const setShadowRoute =
  (deps: Deps) =>
  async (input: { actor: Actor; kind: AiTaskKind; shadow: { route: AiRoute; sampleRate: number } | null }): Promise<void> => {
    requireAdministrator(input.actor);
    const evalRunId = input.shadow ? await passingRun(deps, input.kind, input.shadow.route) : null;
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const table = (await r.aiRoutingTable.find(AiRoutingTable.ID)) ?? AiRoutingTable.seed({}, actorRef(input.actor), deps.clock.now());
      table.setShadow(input.kind, input.shadow, evalRunId, actorRef(input.actor), deps.clock.now());
      await commit(ctx, r.aiRoutingTable, table);
    });
  };
