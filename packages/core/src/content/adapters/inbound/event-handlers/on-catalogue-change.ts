import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { HandlerFactory } from "./types.js";

const actor = SYSTEM("content-catalogue");

/**
 * VersionApproved, ItemHeld, ItemReleased, ItemRetired, ExhibitChanged, ExhibitAlternativeApproved
 * → UpdateLiveCatalogue. Use cases already recalculate in their own transaction; this covers
 * changes made elsewhere and is idempotent. Licence changes need nothing: licences are checked on
 * every catalogue read.
 */
export const onCatalogueChange: HandlerFactory = (content) => {
  const item = async (e: { payload: { itemKind: Parameters<typeof content.updateLiveCatalogue>[0]["itemKind"]; itemId: string } }) =>
    void (await content.updateLiveCatalogue({ actor, itemKind: e.payload.itemKind, itemId: e.payload.itemId }));
  const exhibit = async (e: { payload: { exhibitId: string } }) => void (await content.updateLiveCatalogue({ actor, itemKind: "exhibit_alternative", itemId: e.payload.exhibitId }));
  return {
    VersionApproved: [item],
    ItemHeld: [item],
    ItemReleased: [item],
    ItemRetired: [item],
    ExhibitChanged: [exhibit],
    ExhibitAlternativeApproved: [exhibit],
  };
};
