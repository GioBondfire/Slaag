import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { HandlerFactory } from "./types.js";

const actor = SYSTEM("content-placement");

/** IndexTreeConfirmed / IndexTreeCorrected → PlacePages. */
export const onIndexTreeConfirmed: HandlerFactory = (content) => {
  const place = async (e: { payload: { sourceDocumentId: string } }) => void (await content.placePages({ actor, sourceDocumentId: e.payload.sourceDocumentId }));
  return { IndexTreeConfirmed: [place], IndexTreeCorrected: [place] };
};
