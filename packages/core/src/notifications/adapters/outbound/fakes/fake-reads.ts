import type { StaffPermission, UserId } from "../../../../shared/kernel/actor.js";
import type { PushHolder, TakenDelivery } from "../../../../identity/index.js";
import type { AccountReads, TakenInvitation } from "../../../application/ports/account-reads.js";
import type { BillingReads } from "../../../application/ports/billing-reads.js";
import type { IdentityReads } from "../../../application/ports/identity-reads.js";
import type { DigestChild, PrepReads, SessionFacts, Strategy, TestFacts } from "../../../application/ports/prep-reads.js";

class Reachable {
  /** Every read fails, as when the context can't be reached. */
  unreachable = false;
  protected check(): void {
    if (this.unreachable) throw new Error("context unreachable");
  }
}

export class FakeIdentityReads extends Reachable implements IdentityReads {
  readonly held = new Map<string, Extract<TakenDelivery, { send: true }>>();
  readonly finished: { deliveryId: string; result: string }[] = [];
  readonly addresses = new Map<string, { address: string; proven: boolean }>();
  readonly endedHolders = new Set<string>();
  readonly staff = new Map<string, Set<StaffPermission>>();

  async takeDelivery(id: string): Promise<TakenDelivery> {
    this.check();
    return this.held.get(id) ?? { send: false };
  }
  async finishDelivery(deliveryId: string, result: "sent" | "failedForGood"): Promise<void> {
    this.check();
    this.finished.push({ deliveryId, result });
    this.held.delete(deliveryId);
  }
  async getEmailAddress(userId: UserId): Promise<string | null> {
    this.check();
    const found = this.addresses.get(userId);
    return found?.proven ? found.address : null;
  }
  async getUnprovenEmailAddress(userId: UserId): Promise<string | null> {
    this.check();
    return this.addresses.get(userId)?.address ?? null;
  }
  async isPushHolderLive(holder: PushHolder): Promise<boolean> {
    this.check();
    return !this.endedHolders.has(holder.id);
  }
  async getStaffWith(permission: StaffPermission): Promise<UserId[]> {
    this.check();
    return [...this.staff].filter(([, held]) => held.has(permission)).map(([id]) => id as UserId);
  }
}

interface Family {
  accountId: string;
  brandId: string;
  owner: string;
  parents: string[];
  children: string[];
  language: string;
}

export class FakeAccountReads extends Reachable implements AccountReads {
  readonly families: Family[] = [];
  readonly names = new Map<string, string>();
  readonly invitations = new Map<string, TakenInvitation>();
  /** Runs before every answer, so a test can change things in between. */
  onRead: () => void | Promise<void> = () => {};

  family(accountId: string, brandId: string): Family | undefined {
    return this.families.find((f) => f.accountId === accountId && f.brandId === brandId);
  }
  private async read(accountId: string, brandId: string): Promise<Family | undefined> {
    await this.onRead();
    this.check();
    return this.family(accountId, brandId);
  }
  parentsOf = async (accountId: string, brandId: string) => [...((await this.read(accountId, brandId))?.parents ?? [])];
  async isParentInBrand(userId: string, brandId: string): Promise<boolean> {
    await this.onRead();
    this.check();
    return this.families.some((f) => f.brandId === brandId && f.parents.includes(userId));
  }
  ownerOf = async (accountId: string, brandId: string) => (await this.read(accountId, brandId))?.owner ?? null;
  isChildOf = async (childId: string, accountId: string, brandId: string) => (await this.read(accountId, brandId))?.children.includes(childId) ?? false;
  languageOf = async (accountId: string, brandId: string) => (await this.read(accountId, brandId))?.language ?? "af";
  async firstNameOf(childId: string): Promise<string | null> {
    this.check();
    return this.names.get(childId) ?? null;
  }
  async takeInvitation(id: string): Promise<TakenInvitation> {
    this.check();
    return this.invitations.get(id) ?? { send: false };
  }
  async memberships(after: { accountId: string; brandId: string } | null, limit: number): Promise<{ accountId: string; brandId: string }[]> {
    this.check();
    const key = (f: { accountId: string; brandId: string }) => `${f.accountId}|${f.brandId}`;
    return this.families
      .map(({ accountId, brandId }) => ({ accountId, brandId }))
      .sort((a, b) => (key(a) < key(b) ? -1 : 1))
      .filter((f) => !after || key(f) > key(after))
      .slice(0, limit);
  }
}

export class FakePrepReads extends Reachable implements PrepReads {
  readonly sessions = new Map<string, SessionFacts & { dueRevision: number | null }>();
  readonly tests = new Map<string, TestFacts & { current?: Strategy; suggested?: Strategy | null }>();
  readonly portions = new Map<string, { subject: string; title: string; masteryPercent: number; nextStep: string | null }>();
  readonly digests = new Map<string, DigestChild[]>();
  readonly digestWeeks: { from: Date; to: Date }[] = [];

  async isSessionDue(sessionId: string, revision: number): Promise<boolean> {
    this.check();
    return this.sessions.get(sessionId)?.dueRevision === revision;
  }
  async sessionFacts(sessionId: string): Promise<SessionFacts | null> {
    this.check();
    return this.sessions.get(sessionId) ?? null;
  }
  async testFacts(id: string): Promise<TestFacts | null> {
    this.check();
    return this.tests.get(id) ?? null;
  }
  async portionFacts(id: string) {
    this.check();
    return this.portions.get(id) ?? null;
  }
  async strategyFacts(id: string) {
    this.check();
    const test = this.tests.get(id);
    return test ? { ...test, current: test.current ?? "standard", suggested: test.suggested ?? null } : null;
  }
  async digestFigures(accountId: string, brandId: string, week: { from: Date; to: Date }): Promise<DigestChild[]> {
    this.check();
    this.digestWeeks.push(week);
    return this.digests.get(`${accountId}|${brandId}`) ?? [];
  }
}

export class FakeBillingReads extends Reachable implements BillingReads {
  /** `account|brand` pairs without access. */
  readonly suspended = new Set<string>();
  readonly untrue = new Set<string>();
  async hasSubscriptionAccess(accountId: string, brandId: string): Promise<boolean> {
    this.check();
    return !this.suspended.has(`${accountId}|${brandId}`);
  }
  async isNoticeStillTrue(noticeId: string): Promise<boolean> {
    this.check();
    return !this.untrue.has(noticeId);
  }
}
