import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { HandlerFactory } from "./types.js";

const actor = SYSTEM("content-media");

/** ExhibitMediaChanged → SyncExhibitMedia: publish or unpublish the exhibit's public copy (R16). */
export const onExhibitMedia: HandlerFactory = (content) => ({
  ExhibitMediaChanged: [async (e) => void (await content.syncExhibitMedia({ actor, exhibitId: e.payload.exhibitId }))],
});
