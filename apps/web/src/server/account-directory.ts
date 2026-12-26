import type { AccountMembership, BillingAccess } from "@slaag/core/identity/server";
import type { UserId } from "@slaag/core/shared";

/** What the resolver and Identity read from Account: who belongs to which account of a brand. */
export interface AccountDirectory extends AccountMembership {
  /** A parent's account in this brand; null when the User is in none yet. */
  membershipOf(userId: UserId, brandId: string): Promise<{ accountId: string; owner: boolean; children: readonly UserId[] } | null>;
}

/**
 * Until Account is built. No account exists, so no signed-in User has one: they reach only
 * onboarding. A child can't exist either, so a child's request fails as "can't answer now", which
 * never clears a device's data.
 */
export const accountNotBuilt: AccountDirectory = {
  membershipOf: async () => null,
  accountOfChild: notBuilt("Account"),
  parentSince: notBuilt("Account"),
};

export const billingNotBuilt: BillingAccess = { accessOf: notBuilt("Billing") };

function notBuilt(context: string) {
  return async (): Promise<never> => {
    throw new Error(`${context}'s read side is not built yet`);
  };
}
