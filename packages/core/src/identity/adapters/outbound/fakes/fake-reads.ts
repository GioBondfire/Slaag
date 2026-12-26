import type { UserId } from "../../../../shared/kernel/actor.js";
import type { AccountMembership, BillingAccess } from "../../../application/ports/account-reads.js";

/** Account's and Billing's read sides, until those contexts exist: tests say who belongs where. */
export class FakeAccounts implements AccountMembership, BillingAccess {
  private readonly parents = new Map<string, Date>();
  private readonly children = new Map<string, string>();
  readonly suspended = new Set<string>();
  /** Every read fails, as when Account can't be reached. */
  unreachable = false;

  addParent(userId: UserId, accountId: string, since: Date): void {
    this.parents.set(`${userId}|${accountId}`, since);
  }
  removeParent(userId: UserId, accountId: string): void {
    this.parents.delete(`${userId}|${accountId}`);
  }
  addChild(childId: UserId, accountId: string, brandId: string): void {
    this.children.set(`${childId}|${brandId}`, accountId);
  }
  removeChild(childId: UserId, brandId: string): void {
    this.children.delete(`${childId}|${brandId}`);
  }

  async parentSince(userId: UserId, accountId: string): Promise<Date | null> {
    this.check();
    return this.parents.get(`${userId}|${accountId}`) ?? null;
  }
  async accountOfChild(childId: UserId, brandId: string): Promise<string | null> {
    this.check();
    return this.children.get(`${childId}|${brandId}`) ?? null;
  }
  async accessOf(accountId: string): Promise<"active" | "suspended"> {
    this.check();
    return this.suspended.has(accountId) ? "suspended" : "active";
  }
  private check(): void {
    if (this.unreachable) throw new Error("account unreachable");
  }
}
