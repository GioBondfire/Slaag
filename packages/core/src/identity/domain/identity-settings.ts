const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Identity's decided defaults, in one place (IDENTITY-CONTEXT.md §4.3). Milliseconds. */
export const IdentitySettings = {
  linkCodeLifetime: 15 * MINUTE,
  challengeLifetime: 2 * MINUTE,
  childAccessTokenLifetime: 30 * MINUTE,
  webHandOverLifetime: 30 * DAY,
  webSignInLifetime: 30 * DAY,
  /**
   * Android: until sign-out, in practice. Every use moves the end on, so only a phone that stays
   * unused this long signs out. 400 days is the most the provider accepts (it is the cookie limit).
   */
  androidSignInLifetime: 400 * DAY,
  /** How recent Google's auth_time must be to re-authenticate ("the last few minutes", I49). */
  googleReauthenticationWindow: 5 * MINUTE,
  verificationLinkLifetime: 1 * DAY,
  resetLinkLifetime: 1 * HOUR,
  setPasswordLinkLifetime: 7 * DAY,
  /** How long an email without a link (a notice) may still be sent. */
  noticeLifetime: 1 * DAY,
  /** The final copy of the address after an account deletion (I60): the last email waits for every step (NOTIFICATIONS-CONTEXT.md N26). */
  finalDeliveryLifetime: 30 * DAY,
  /** Ended link codes are kept this long past their expiry. */
  linkCodeRetention: 1 * DAY,
  signingKeyRotationPeriod: 180 * DAY,
} as const;
