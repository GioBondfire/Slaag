import type { AccountReads } from "../../../application/ports/account-reads.js";
import type { BillingReads } from "../../../application/ports/billing-reads.js";
import type { PrepReads } from "../../../application/ports/prep-reads.js";

/**
 * Account, Prep and Billing are not built yet. Every read fails, and the alert types that need one
 * aren't switched on, so nothing is ever sent on a guess.
 */
const fail = (what: string) => async (): Promise<never> => {
  throw new Error(`${what}'s read side is not built yet`);
};
const account = fail("Account");
const prep = fail("Prep");
const billing = fail("Billing");

export const unconfiguredAccountReads: AccountReads = { parentsOf: account, isParentInBrand: account, ownerOf: account, isChildOf: account, firstNameOf: account, languageOf: account, takeInvitation: account, memberships: account };
export const unconfiguredPrepReads: PrepReads = { isSessionDue: prep, sessionFacts: prep, testFacts: prep, portionFacts: prep, strategyFacts: prep, digestFigures: prep };
export const unconfiguredBillingReads: BillingReads = { hasSubscriptionAccess: billing, isNoticeStillTrue: billing };
