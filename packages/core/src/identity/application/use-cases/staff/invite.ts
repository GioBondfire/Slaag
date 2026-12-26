import type { StaffPermission, UserId } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { staffPermissions } from "../../../domain/users/staff-permission.js";
import { normaliseEmail } from "../../../domain/users/normalised-email.js";
import type { Deps } from "../../deps.js";
import { queueEmail } from "../../email-outbox.js";
import type { StaffPermissionChange } from "../../ports/repositories.js";
import { userForProfile } from "../sign-in/user-for-profile.js";
import { writeStaffPermissions } from "./permission-writer.js";

export interface Invitation {
  userId: UserId;
  /** Null when the person signs in with the details they already have (I43). */
  setPasswordLink: string | null;
}

/**
 * Finds or creates the person, gives them the permissions and queues the invitation. Someone who has
 * proven the address and can sign in gets no link, so an invitation never replaces a password (I43).
 */
export async function invite(
  deps: Deps,
  input: { email: string; permissions: readonly StaffPermission[]; language: string; invitedBy: string; reason: StaffPermissionChange["reason"]; check?: (users: { countActiveAdministrators(): Promise<number> }) => Promise<void> },
): Promise<Invitation> {
  const email = normaliseEmail(input.email);
  const permissions = staffPermissions(input.permissions);
  invariant(permissions.length > 0, "error.staff.no_permissions");
  const profile = await deps.signInProvider.createStaffProfile(email, email.split("@")[0] as string);
  const user = await userForProfile(deps, profile.ref, { app: "backOffice" });
  const canSignIn = profile.emailVerified && profile.methods.length > 0;
  const write = (queue: boolean, link: string | null) =>
    deps.uow.run(async (ctx) => {
      const { users } = ctx.repos.identity;
      await writeStaffPermissions(deps, ctx, { userId: user.id, permissions, changedBy: input.invitedBy, reason: input.reason, ...(input.check ? { check: () => input.check!(users) } : {}) });
      if (queue) {
        await queueEmail(deps, ctx, { kind: link === null ? "staffInvitationExisting" : "staffInvitation", userId: user.id, recipient: email, link, brandId: null, language: input.language });
      }
    });
  if (canSignIn) {
    await write(true, null);
    return { userId: user.id, setPasswordLink: null };
  }
  // The link last: it must not exist unless the permissions were really granted.
  await write(false, null);
  const link = await deps.signInProvider.issueSetPasswordLink(profile.ref);
  await deps.uow.run((ctx) => queueEmail(deps, ctx, { kind: "staffInvitation", userId: user.id, recipient: email, link, brandId: null, language: input.language }));
  return { userId: user.id, setPasswordLink: link };
}
