import type { HandOverIssue } from "./hand-over-ref.js";

/** The live facts a hand-over depends on, read at each renewal and when a prep session starts (I55). */
export interface HandOverFacts {
  /** The issuing parent; null when there is no such User. */
  parent: { signInsEndedAt: Date | null; erased: boolean } | null;
  /** Whether the provider still has the parent sign-in the hand-over names. */
  parentSignInExists: boolean;
  /** Since when the issuer has been a parent of the account; null if they are not one now. */
  parentOfAccountSince: Date | null;
  child: { erased: boolean } | null;
  childInAccount: boolean;
}

/** Child mode ends with anything that ends the issuing parent's authority (I41, I54). */
export function isHandOverLive(issue: HandOverIssue, facts: HandOverFacts): boolean {
  const { parent, child } = facts;
  if (!parent || parent.erased || !child || child.erased || !facts.childInAccount) return false;
  if (!facts.parentSignInExists) return false;
  if (parent.signInsEndedAt !== null && issue.issuedAt <= parent.signInsEndedAt) return false;
  return facts.parentOfAccountSince !== null && facts.parentOfAccountSince <= issue.issuedAt;
}
