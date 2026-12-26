import type { AccountMembership, BillingAccess } from "../../application/ports/account-reads.js";

/**
 * Account and Billing are not built yet. Every read fails, so whatever depends on one (child mode,
 * a hand-over's prep session) is refused rather than let through. Linked devices need neither.
 */
const fail = (what: string) => async (): Promise<never> => {
  throw new Error(`${what} is not built yet`);
};

export const unconfiguredAccountMembership: AccountMembership = { parentSince: fail("Account's read side"), accountOfChild: fail("Account's read side") };
export const unconfiguredBillingAccess: BillingAccess = { accessOf: fail("Billing's read side") };
