import type { Actor } from "../../../shared/kernel/actor.js";
import { NotAuthorised } from "../../../shared/kernel/errors.js";

export const FRESH_SIGN_IN_MS = 10 * 60_000;

/**
 * Whether a parent proved who they are recently enough to delete the account, change billing or
 * remove a parent (AC-A1d). Google in the Android app always counts: it can't be forced to ask
 * again (I42). The app is the sign-in's stamped one, so a web sign-in never gains the exception.
 */
export function isFresh(actor: Actor, now: Date): boolean {
  if (actor.kind !== "parent") return false;
  if (actor.method === "google" && actor.app === "android") return true;
  const age = now.getTime() - actor.authenticatedAt.getTime();
  return age >= 0 && age <= FRESH_SIGN_IN_MS;
}

export function requireFreshSignIn(actor: Actor, now: Date): void {
  if (!isFresh(actor, now)) throw new NotAuthorised("error.auth.sign_in_again");
}
