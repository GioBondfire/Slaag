import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { ItemKind } from "../../domain/review/versioned-item.js";

/** Version history and transitions of one item. Curator. */
export const itemHistory =
  (deps: Deps) =>
  async (input: { actor: Actor; itemKind: ItemKind; itemId: string }) => {
    requireCurator(input.actor);
    return deps.reads.history.history(input.itemKind, input.itemId);
  };
