import { NotAuthorised, NotFound } from "../../../../shared/kernel/errors.js";
import { decideLinking } from "../../../domain/sign-in/linking-rule.js";
import type { SignInScope } from "../../../domain/sign-in/sign-in-scope.js";
import type { Deps } from "../../deps.js";
import { proveEmail } from "./prove-email.js";

/**
 * Provider hook, "another method wants to join this profile" (AC-A1b, I24, I51). Throws to refuse.
 * A verified Google sign-in on an unproven address removes the password somebody typed for it.
 */
export const linkSignInMethod =
  (deps: Deps) =>
  async (input: { profileRef: string; method: "password" | "google"; googleEmailVerified: boolean; scope: SignInScope }): Promise<void> => {
    const profile = await deps.signInProvider.findProfile(input.profileRef);
    if (!profile) throw new NotFound("SignInProfile", input.profileRef);
    const decision = decideLinking(profile, input.method, input.googleEmailVerified);
    if (!decision.allowed) throw new NotAuthorised("error.auth.method_not_linked");
    if (decision.removePassword) await deps.signInProvider.removePassword(input.profileRef);
    if (decision.provesEmail) await proveEmail(deps)({ profileRef: input.profileRef, scope: input.scope, provenAt: deps.clock.now() });
  };
