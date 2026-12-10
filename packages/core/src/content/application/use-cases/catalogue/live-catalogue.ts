import { type Actor, requireAdministrator, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import type { ItemKind } from "../../../domain/review/versioned-item.js";
import type { Deps } from "../../deps.js";
import { recalculate } from "../../services/catalogue-recalculation.js";

/**
 * Recalculates the stored liveness of an item and its dependants (UpdateLiveCatalogue). Use cases
 * already do this in the transaction that changes an item; this event-handler entry point covers
 * changes raised elsewhere (holds, retirements, licence changes). Event handler.
 */
export const updateLiveCatalogue =
  (deps: Deps) =>
  async (input: { actor: Actor; itemKind: ItemKind | "fact"; itemId: string }): Promise<void> => {
    requireSystemOrCurator(input.actor);
    await deps.uow.run((ctx) => recalculate(ctx, deps, input.itemKind, input.itemId));
  };

/** Rebuilds the whole live catalogue projection from the aggregates (repair). Administrator. */
export const rebuildLiveCatalogue =
  (deps: Deps) =>
  async (input: { actor: Actor; sourceDocumentIds: string[] }): Promise<{ facts: number }> => {
    requireAdministrator(input.actor);
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      await r.catalogue.clear(input.sourceDocumentIds);
      const facts = new Set<string>();
      for (const s of input.sourceDocumentIds) for (const a of await r.anchors.listBySource(s)) facts.add(a.factId);
      for (const f of facts) await recalculate(ctx, deps, "fact", f);
      return { facts: facts.size };
    });
  };
