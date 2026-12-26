import { type Actor, requireAdministrator, type StaffPermission, type UserId } from "../../../shared/kernel/actor.js";
import type { LinkedDeviceSummary } from "../../domain/contract/linked-device-summary.js";
import { normaliseEmail } from "../../domain/users/normalised-email.js";
import type { Deps } from "../deps.js";
import type { SignInProfile } from "../ports/sign-in-provider.js";
import { linkedDeviceSummary } from "./get-linked-devices.js";

/** What support may see of one User. Never a hash, a token or the provider's IDs. */
export interface SupportUserView {
  userId: UserId;
  isChild: boolean;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  signInMethods: readonly ("password" | "google")[];
  staffPermissions: readonly StaffPermission[];
  backOfficeActivatedAt: Date | null;
  erased: boolean;
  devices: (LinkedDeviceSummary & { brandId: string; revokedAt: Date | null; revocationReason: string | null })[];
}

/** System administrator: by email address (parents and staff) or by User ID (children have no email). */
export const supportUserLookup =
  (deps: Deps) =>
  async (input: { actor: Actor; email: string } | { actor: Actor; userId: string }): Promise<SupportUserView | null> => {
    requireAdministrator(input.actor);
    let profile: SignInProfile | null = null;
    if ("email" in input) {
      profile = await deps.signInProvider.findProfileByEmail(normaliseEmail(input.email));
      if (!profile) return null;
    }
    const found = await deps.uow.run(async ({ repos }) => {
      const { users, devices } = repos.identity;
      const user = profile ? await users.findByProfile(profile.ref) : "userId" in input ? await users.find(input.userId as UserId) : undefined;
      return user ? { user, links: await devices.ofChild(user.id) } : null;
    });
    if (!found) return null;
    const { user, links } = found;
    if (!profile && user.signInProfileRef && !user.isErased) profile = await deps.signInProvider.findProfile(user.signInProfileRef);
    return {
      userId: user.id,
      isChild: user.isChild,
      email: profile?.email ?? null,
      emailVerified: profile?.emailVerified ?? false,
      name: profile?.name ?? null,
      signInMethods: profile?.methods ?? [],
      staffPermissions: user.staffPermissions,
      backOfficeActivatedAt: user.backOfficeActivatedAt,
      erased: user.isErased,
      devices: links.map((d) => {
        const { brandId, revokedAt, revocationReason } = d.snapshot();
        return { ...linkedDeviceSummary(d), brandId, revokedAt, revocationReason };
      }),
    };
  };
