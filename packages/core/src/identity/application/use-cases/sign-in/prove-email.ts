import type { SignInScope } from "../../../domain/sign-in/sign-in-scope.js";
import { commit, type Deps } from "../../deps.js";
import { userForProfile } from "./user-for-profile.js";

/**
 * The one "email proven" step (I51): a followed verification link, a verified Google sign-in, or a
 * completed reset. Marks the address proven, cancels every other link and ends earlier sign-ins.
 * Whether the password stays is the caller's (linking rule, reset). Safe to repeat.
 */
export const proveEmail =
  (deps: Deps) =>
  async (input: { profileRef: string; scope: SignInScope; provenAt: Date; keepSignIn?: string }): Promise<void> => {
    const user = await userForProfile(deps, input.profileRef, input.scope);
    await deps.signInProvider.markEmailProven(input.profileRef);
    await deps.signInProvider.endSignIns(input.profileRef, input.provenAt, input.keepSignIn);
    await deps.uow.run(async (ctx) => {
      const { users, emailDeliveries } = ctx.repos.identity;
      const locked = await users.lock(user.id);
      if (!locked || locked.isErased) return;
      locked.endSignIns(input.provenAt);
      await commit(ctx, users, locked);
      await emailDeliveries.deleteForUser(user.id, ["verifyEmail", "resetPassword", "staffInvitation"]);
    });
  };
