import type { UserId } from "../../shared/kernel/actor.js";

/** For Account. Billing gets `isEmailVerified` from the composition root the same way. */
export interface IdentityForAccount {
  /** A new child User with no email, name or sign-in method; Account keeps the child's profile. */
  createChildUser(): Promise<UserId>;
  isEmailVerified(userId: UserId): Promise<boolean>;
  /** Null for a child or an erased User. */
  getEmailAddress(userId: UserId): Promise<string | null>;
}
