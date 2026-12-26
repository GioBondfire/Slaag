import type { SignInScope } from "../../../domain/sign-in/sign-in-scope.js";
import { commit, type Deps } from "../../deps.js";
import { userForProfile } from "./user-for-profile.js";

/**
 * Provider hook, after a password reset or "sign out everywhere": every sign-in on every brand and
 * app ends, and every hand-over issued until then stops at its next renewal (I41). Linked devices
 * keep working (I46). `at` is when it happened, so a late repeat never ends a newer sign-in.
 */
export const endAllSignIns =
  (deps: Deps) =>
  async (input: { profileRef: string; scope: SignInScope; at: Date; reason: "passwordReset" | "signOutEverywhere" }): Promise<void> => {
    const user = await userForProfile(deps, input.profileRef, input.scope);
    await deps.signInProvider.endSignIns(input.profileRef, input.at);
    await deps.uow.run(async (ctx) => {
      const { users } = ctx.repos.identity;
      const locked = await users.lock(user.id);
      if (!locked) return;
      locked.endSignIns(input.at);
      await commit(ctx, users, locked);
    });
  };
