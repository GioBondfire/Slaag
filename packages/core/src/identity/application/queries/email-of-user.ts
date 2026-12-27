import type { UserId } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { SignInProfile } from "../ports/sign-in-provider.js";

async function profileOf(deps: Deps, userId: UserId): Promise<SignInProfile | null> {
  const user = await deps.uow.run(({ repos }) => repos.identity.users.find(userId));
  return !user || user.isErased || !user.signInProfileRef ? null : deps.signInProvider.findProfile(user.signInProfileRef);
}

/** Checkout needs it (Billing), and accepting an invitation (Account). */
export const isEmailVerified = (deps: Deps) => async (userId: UserId): Promise<boolean> => (await profileOf(deps, userId))?.emailVerified ?? false;

/** Null for a child and for an erased User. */
export const getEmailAddress = (deps: Deps) => async (userId: UserId): Promise<string | null> => (await profileOf(deps, userId))?.email ?? null;

/** Notifications sends alerts only to an address its owner has proven. */
export const getProvenEmailAddress = (deps: Deps) => async (userId: UserId): Promise<string | null> => {
  const profile = await profileOf(deps, userId);
  return profile?.emailVerified ? profile.email : null;
};
