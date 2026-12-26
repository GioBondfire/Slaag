import { IdentitySettings } from "../identity-settings.js";

/** A stored challenge: single use, for one link, valid 2 minutes (I65). Only its hash is kept. */
export interface SignInChallenge {
  hash: string;
  linkId: string;
  expiresAt: Date;
}

export const issueChallenge = (hash: string, linkId: string, now: Date): SignInChallenge => ({
  hash,
  linkId,
  expiresAt: new Date(now.getTime() + IdentitySettings.challengeLifetime),
});
