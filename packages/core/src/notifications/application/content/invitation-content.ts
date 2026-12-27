import { type LoadContent, NOT_TRUE } from "./content-loader.js";

/** Account holds the invited address, and knows whether the invitation is still open. */
export const invitationContent: LoadContent<"parentInvited"> = async (deps, notice) => {
  const taken = await deps.account.takeInvitation(notice.need("invitationId"));
  if (!taken.send) return NOT_TRUE;
  const { recipient, link, brandId, language } = taken;
  return { send: true, email: { link }, push: null, opens: null, held: { recipient, brandId, language } };
};
