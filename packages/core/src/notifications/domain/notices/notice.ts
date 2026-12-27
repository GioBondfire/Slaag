import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import type { AlertType } from "../contract/alert-types.js";
import { ALERT_CATALOGUE, type AlertDefinition } from "../catalogue/alert-catalogue.js";

/** IDs of what the alert is about. Never a name, address, link or result (N5). */
export interface NoticeSubject {
  childId?: string;
  sessionId?: string;
  sessionRevision?: number;
  assessmentId?: string;
  portionId?: string;
  heldDeliveryId?: string;
  invitationId?: string;
  billingNoticeId?: string;
  deletionId?: string;
  questionId?: string;
  sourceDocumentId?: string;
  limitSubjectType?: string;
  limitSubjectId?: string;
  limitKey?: string;
  budgetPercent?: number;
  digestWeekEndsAt?: Date;
  /** Billing's figures for its own emails. */
  amountCents?: number;
  /** A calendar date, yyyy-mm-dd. */
  effectiveOn?: string;
}

/** What a cause says about one notice, before it is stored. */
export interface NoticeSeed {
  alertType: AlertType;
  sourceKey: string;
  /** Null: staff, or an email whose brand travels with the address. */
  brandId: string | null;
  /** Null: staff, sign-in and deletion emails. */
  accountId: string | null;
  /** Only where the cause gives it. */
  language: string | null;
  subject: NoticeSubject;
  occurredAt: Date;
  dueAt: Date;
  /** Payment problems only (N24). */
  deadline?: Date | null;
}

export type NoticeDropReason = "stale" | "accountDeleted" | "overtaken";

export interface NoticeState extends Omit<NoticeSeed, "deadline"> {
  id: string;
  deadline: Date | null;
  staleAt: Date;
  state: "waiting" | "planned" | "dropped";
  dropReason: NoticeDropReason | null;
  /** When to plan it; later than `dueAt` after a failed try. */
  planAt: Date;
  planAttempts: number;
  createdAt: Date;
}

/** The thing to tell. Planned at most once: Waiting → Planned, or Dropped. */
export class Notice extends AggregateRoot<NoticeState> {
  static create(id: string, seed: NoticeSeed, now: Date): Notice {
    const staleAt = new Date(seed.dueAt.getTime() + ALERT_CATALOGUE[seed.alertType].staleAfter);
    return new Notice({ ...seed, id, deadline: seed.deadline ?? null, staleAt, state: "waiting", dropReason: null, planAt: seed.dueAt, planAttempts: 0, createdAt: now }, 0);
  }
  static restore(state: NoticeState, revision: number): Notice {
    return new Notice(state, revision);
  }

  get alertType(): AlertType {
    return this.state.alertType;
  }
  get definition(): AlertDefinition {
    return ALERT_CATALOGUE[this.state.alertType];
  }
  get subject(): Readonly<NoticeSubject> {
    return this.state.subject;
  }
  get brandId() {
    return this.state.brandId;
  }
  get accountId() {
    return this.state.accountId;
  }
  get language() {
    return this.state.language;
  }
  get occurredAt() {
    return this.state.occurredAt;
  }
  get dueAt() {
    return this.state.dueAt;
  }
  get staleAt() {
    return this.state.staleAt;
  }
  get deadline() {
    return this.state.deadline;
  }
  get isWaiting() {
    return this.state.state === "waiting";
  }
  get planAttempts() {
    return this.state.planAttempts;
  }
  get dropReason() {
    return this.state.dropReason;
  }

  isStale(now: Date): boolean {
    return this.state.staleAt <= now;
  }

  /** An ID the alert can't do without. */
  need<K extends keyof NoticeSubject>(key: K): NonNullable<NoticeSubject[K]> {
    const value = this.state.subject[key];
    invariant(value !== undefined && value !== null, "error.notification.subject_missing", { alertType: this.state.alertType, key });
    return value as NonNullable<NoticeSubject[K]>;
  }

  markPlanned(): void {
    invariant(this.isWaiting, "error.notification.already_planned");
    this.state.state = "planned";
  }
  drop(reason: NoticeDropReason): void {
    invariant(this.isWaiting, "error.notification.already_planned");
    this.state.state = "dropped";
    this.state.dropReason = reason;
  }
  /** Another context couldn't say who to tell. */
  postpone(until: Date): void {
    this.state.planAttempts++;
    this.state.planAt = until;
  }
}
