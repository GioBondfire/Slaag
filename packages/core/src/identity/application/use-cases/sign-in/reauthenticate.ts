import { type Actor, requireParent } from "../../../../shared/kernel/actor.js";
import { invariant, InvariantViolation, NotAuthorised } from "../../../../shared/kernel/errors.js";
import { provesRecentGoogleSignIn } from "../../../domain/sign-in/authentication-time.js";
import type { Deps } from "../../deps.js";

export type ReauthenticationResult = { outcome: "confirmed"; authenticatedAt: Date } | { outcome: "notConfirmed" } | { outcome: "tryAgainLater" };

/** Parent, with their password: this one sign-in becomes fresh (AC-A1d). Attempts count like sign-ins. */
export const reauthenticate =
  (deps: Deps) =>
  async (input: { actor: Actor; password: string }): Promise<ReauthenticationResult> => {
    const { actor } = input;
    requireParent(actor);
    const user = await deps.uow.run(({ repos }) => repos.identity.users.find(actor.userId));
    const profileRef = user?.signInProfileRef;
    if (!user || user.isErased || !profileRef) throw new NotAuthorised("error.auth.parent_only");
    const slot = await deps.usageLimits.reserve([{ type: "user", id: user.id }], "signIn.failedPassword", deps.ids.next("attempt"));
    if (!slot.allowed) return { outcome: "tryAgainLater" };
    if (!(await deps.signInProvider.passwordMatches(profileRef, input.password))) return { outcome: "notConfirmed" };
    await deps.usageLimits.refund(slot.reservation);
    const authenticatedAt = deps.clock.now();
    await deps.signInProvider.setAuthenticatedAt(actor.signInId, authenticatedAt);
    return { outcome: "confirmed", authenticatedAt };
  };

/** Parent on the web who signs in with Google: where to send the browser (I49). */
export const startGoogleReauthentication =
  (deps: Deps) =>
  async (input: { actor: Actor; headers: Headers; returnTo: string }): Promise<{ url: string; responseCookies: string[] }> => {
    const { actor } = input;
    requireParent(actor);
    invariant(actor.app === "web", "error.auth.reauthentication_failed");
    return deps.signInProvider.startGoogleReauthentication(input.headers, { signInId: actor.signInId, scope: { app: "web", brand: actor.brandId } }, input.returnTo);
  };

/**
 * Provider hook, when the browser is back from Google's forced prompt (I49). Accepted only with
 * Google's own `auth_time`, for the Google account this User already has, on the sign-in that asked.
 */
export const confirmGoogleReauthentication =
  (deps: Deps) =>
  async (input: { signInId: string; sameGoogleAccount: boolean; authTime: Date | null }): Promise<void> => {
    if (!input.sameGoogleAccount || !provesRecentGoogleSignIn(input.authTime, deps.clock.now())) throw new InvariantViolation("error.auth.reauthentication_failed");
    await deps.signInProvider.setAuthenticatedAt(input.signInId, input.authTime as Date);
  };
