import type { UserId } from "../../../../shared/kernel/actor.js";
import type { SignInScope } from "../../../domain/sign-in/sign-in-scope.js";
import type { Deps } from "../../deps.js";
import { userForProfile } from "./user-for-profile.js";

/** Provider hook, "a profile was created": gives it its Slaag User. Never creates an account (I30, I52). */
export const registerUser =
  (deps: Deps) =>
  async (input: { profileRef: string; scope: SignInScope }): Promise<{ userId: UserId }> => ({ userId: (await userForProfile(deps, input.profileRef, input.scope)).id });
