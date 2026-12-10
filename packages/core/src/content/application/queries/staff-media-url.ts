import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";

/** A short-lived link to a private image (page photo, crop, upload) for a curator (R16). */
export const staffMediaUrl =
  (deps: Deps) =>
  async (input: { actor: Actor; ref: string }): Promise<{ url: string }> => {
    requireCurator(input.actor);
    return { url: await deps.media.signedStaffUrl(input.ref, input.actor) };
  };
