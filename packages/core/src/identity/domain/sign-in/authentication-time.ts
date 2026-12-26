import { IdentitySettings } from "../identity-settings.js";

/** For a sign-in with no proof of when the person last proved who they are: never fresh. */
export const NEVER_PROVEN = new Date(0);

/**
 * `authenticatedAt` of a new sign-in. A password was typed now. Google may have signed the browser in
 * silently, so only its `auth_time` counts, and without one the sign-in is never fresh (I49, I50).
 */
export function authenticatedAtOf(method: "password" | "google", googleAuthTime: Date | null, now: Date): Date {
  if (method === "password") return now;
  if (googleAuthTime === null) return NEVER_PROVEN;
  return googleAuthTime > now ? now : googleAuthTime;
}

/** Whether Google really asked just now. Missing evidence is refused, never assumed (I49). */
export function provesRecentGoogleSignIn(authTime: Date | null, now: Date): boolean {
  if (authTime === null) return false;
  const age = now.getTime() - authTime.getTime();
  // A little clock difference with Google is normal.
  return age >= -60_000 && age <= IdentitySettings.googleReauthenticationWindow;
}
