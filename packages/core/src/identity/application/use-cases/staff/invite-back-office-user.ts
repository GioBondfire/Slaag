import { type Actor, requireAdministrator, type StaffPermission, type UserId } from "../../../../shared/kernel/actor.js";
import type { Deps } from "../../deps.js";
import { invite } from "./invite.js";

/** System administrator. The link goes only into the email, never back to whoever invites. */
export const inviteBackOfficeUser =
  (deps: Deps) =>
  async (input: { actor: Actor; email: string; permissions: readonly StaffPermission[]; language: string }): Promise<{ userId: UserId }> => {
    requireAdministrator(input.actor);
    const invitedBy = input.actor.kind === "staff" ? input.actor.userId : "";
    const { userId } = await invite(deps, { email: input.email, permissions: input.permissions, language: input.language, invitedBy, reason: "invited" });
    return { userId };
  };
