import { type Actor, actorRef, requireAdministrator } from "../../../../shared/kernel/actor.js";
import type { AiTaskKind } from "../../../domain/ai-work/ai-routing-table.js";
import { AiRoutingTable } from "../../../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../../../domain/ai-work/provenance.js";
import { commit, type Deps } from "../../deps.js";

/** Points a task kind at a route, freely (no evaluation gate, R14). Administrator. */
export const setAiRoute =
  (deps: Deps) =>
  async (input: { actor: Actor; kind: AiTaskKind; route: AiRoute }): Promise<void> => {
    requireAdministrator(input.actor);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const table = (await r.aiRoutingTable.find(AiRoutingTable.ID)) ?? AiRoutingTable.seed({}, actorRef(input.actor), deps.clock.now());
      table.setRoute(input.kind, input.route, actorRef(input.actor), deps.clock.now());
      await commit(ctx, r.aiRoutingTable, table);
    });
  };

/** Sets (or clears, with null) a task kind's challenger route and sample rate. Administrator. */
export const setShadowRoute =
  (deps: Deps) =>
  async (input: { actor: Actor; kind: AiTaskKind; shadow: { route: AiRoute; sampleRate: number } | null }): Promise<void> => {
    requireAdministrator(input.actor);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const table = (await r.aiRoutingTable.find(AiRoutingTable.ID)) ?? AiRoutingTable.seed({}, actorRef(input.actor), deps.clock.now());
      table.setShadow(input.kind, input.shadow, actorRef(input.actor), deps.clock.now());
      await commit(ctx, r.aiRoutingTable, table);
    });
  };
