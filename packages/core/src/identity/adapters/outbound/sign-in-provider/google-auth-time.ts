/**
 * When Google last really asked the person to sign in, from the claims of its ID token (I49).
 * Seconds since 1970; null when missing or odd, which every caller treats as "not proven".
 */
export function googleAuthTime(claims: Record<string, unknown> | undefined): Date | null {
  const t = claims?.auth_time;
  return typeof t === "number" && Number.isSafeInteger(t) && t > 0 ? new Date(t * 1000) : null;
}

/**
 * Asks Google to sign the person in again and to say when it did. Google sends `auth_time` only if
 * "Session age claims" is on for the OAuth client; without it re-authentication is refused.
 */
export const FORCED_GOOGLE_PROMPT: Record<string, string> = {
  prompt: "login",
  max_age: "0",
  claims: JSON.stringify({ id_token: { auth_time: { essential: true } } }),
};
