import type { LoadContent } from "./content-loader.js";
import { NOT_TRUE } from "./content-loader.js";

type SignInEmail = "verifyEmail" | "existingSignIn" | "googleSignIn" | "resetPassword" | "staffInvitation" | "staffInvitationExisting";

/** Identity hands over the address and link, unless the email is pointless by now (I63). */
export const signInContent =
  <T extends SignInEmail>(type: T): LoadContent<T> =>
  async (deps, notice) => {
    const taken = await deps.identity.takeDelivery(notice.need("heldDeliveryId"));
    if (!taken.send || taken.kind !== type) return NOT_TRUE;
    const { recipient, link, brandId, language } = taken;
    return { send: true, email: { link }, push: null, opens: null, held: { recipient, brandId, language } } as Awaited<ReturnType<LoadContent<T>>>;
  };
