import type { UserId } from "../../../shared/kernel/actor.js";

/**
 * What Identity asks Account's read side (I54, I55). If Account can't answer it throws, and nothing
 * is granted.
 */
export interface AccountMembership {
  /** Since when the User has been a parent of the account, without a break; null if not one now. */
  parentSince(userId: UserId, accountId: string): Promise<Date | null>;
  /** The account the child belongs to in this brand; null if none. */
  accountOfChild(childId: UserId, brandId: string): Promise<string | null>;
}

/** What Identity asks Billing's read side (I57). */
export interface BillingAccess {
  accessOf(accountId: string, brandId: string): Promise<"active" | "suspended">;
}
