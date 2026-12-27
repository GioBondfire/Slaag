import type { AlertType } from "../contract/alert-types.js";
import type { NoticeSeed, NoticeSubject } from "../notices/notice.js";
import { sourceKey } from "../notices/source-key.js";

interface HeldEmail {
  deliveryId: string;
  brandId: string | null;
  language: string;
}
interface AboutChild {
  childId: string;
  accountId: string;
  brandId: string;
}
type By = { actor: "child" | "parent" };

export type BillingNoticeKind = "paymentOverdue" | "subscriptionSuspended" | "subscriptionReactivated" | "cancellationConfirmed" | "feeChanging" | "refundIssued";

/**
 * The events that lead to a notice, with the fields Notifications reads from each. Prep, Account and
 * Billing aren't built: their shapes here are what Notifications asks of them (§9.2).
 */
export interface NoticeableEvents {
  EmailVerificationRequested: HeldEmail;
  ExistingSignInNoticeRequested: HeldEmail;
  GoogleSignInNoticeRequested: HeldEmail;
  PasswordResetRequested: HeldEmail;
  StaffInvited: HeldEmail;
  StaffInvitedExisting: HeldEmail;
  IdentityErasureCompleted: { deletionId: string; finalDeliveryId: string | null };

  ParentInvited: { invitationId: string; accountId: string; brandId: string; language: string };
  AccountDeletionCompleted: { deletionId: string; finalDeliveryId: string | null };

  BillingNoticeDue: { noticeId: string; accountId: string; brandId: string; kind: BillingNoticeKind; amountCents?: number | undefined; effectiveOn?: string | undefined; deadline?: Date | undefined };

  AssessmentAdded: AboutChild & By & { assessmentId: string };
  AssessmentChanged: AboutChild & By & { assessmentId: string };
  SessionScheduled: AboutChild & { sessionId: string; revision: number; scheduledAt: Date };
  SessionMissed: AboutChild & { sessionId: string };
  SessionCompleted: AboutChild & { sessionId: string };
  PortionCompleted: AboutChild & { portionId: string };
  StrategySwitched: AboutChild & { assessmentId: string; by: "child" | "parent" | "replanning" };
  StrategySwitchSuggested: AboutChild & { assessmentId: string };
  NotEnoughTime: AboutChild & { assessmentId: string };

  UsageLimitReached: { subjectType: string; subjectId: string; limitKey: string; alertsStaff: boolean };
  ContentBudgetReached: { percent: number };
  SourcePipelinePaused: { sourceDocumentId: string };
  ProblemReportThresholdReached: { questionId: string };
}
export type NoticeableEventType = keyof NoticeableEvents;

export interface NoticeableEvent<T extends NoticeableEventType = NoticeableEventType> {
  eventId: string;
  occurredAt: Date;
  payload: NoticeableEvents[T];
}

interface Trigger<T extends NoticeableEventType> {
  /** Every type the event can lead to; decides whether the event is listened to at all. */
  alertTypes: readonly AlertType[];
  seeds(event: NoticeableEvent<T>): NoticeSeed[];
}

type Told = Partial<Pick<NoticeSeed, "brandId" | "accountId" | "language" | "dueAt" | "sourceKey" | "deadline">>;

const seed = (e: NoticeableEvent, alertType: AlertType, subject: NoticeSubject, told: Told = {}): NoticeSeed => ({
  alertType,
  sourceKey: sourceKey.event(e.eventId, alertType),
  brandId: null,
  accountId: null,
  language: null,
  subject,
  occurredAt: e.occurredAt,
  dueAt: e.occurredAt,
  ...told,
});

type SignInEvent = "EmailVerificationRequested" | "ExistingSignInNoticeRequested" | "GoogleSignInNoticeRequested" | "PasswordResetRequested" | "StaffInvited" | "StaffInvitedExisting";
const signInEmail = <T extends SignInEvent>(type: AlertType): Trigger<T> => ({
  alertTypes: [type],
  seeds: (e) => [seed(e, type, { heldDeliveryId: e.payload.deliveryId }, { brandId: e.payload.brandId, language: e.payload.language })],
});

/** The brand and language come with the address, when it is collected. */
const deletionEmail = <T extends "IdentityErasureCompleted" | "AccountDeletionCompleted">(type: AlertType): Trigger<T> => ({
  alertTypes: [type],
  seeds: (e) => (e.payload.finalDeliveryId === null ? [] : [seed(e, type, { heldDeliveryId: e.payload.finalDeliveryId, deletionId: e.payload.deletionId })]),
});

const family = ({ accountId, brandId }: AboutChild): Told => ({ accountId, brandId });

const BILLING_KINDS: readonly BillingNoticeKind[] = ["paymentOverdue", "subscriptionSuspended", "subscriptionReactivated", "cancellationConfirmed", "feeChanging", "refundIssued"];

/** Event → alert types, due time, source key and subject IDs. */
export const EVENT_TRIGGERS: { [T in NoticeableEventType]: Trigger<T> } = {
  EmailVerificationRequested: signInEmail("verifyEmail"),
  ExistingSignInNoticeRequested: signInEmail("existingSignIn"),
  GoogleSignInNoticeRequested: signInEmail("googleSignIn"),
  PasswordResetRequested: signInEmail("resetPassword"),
  StaffInvited: signInEmail("staffInvitation"),
  StaffInvitedExisting: signInEmail("staffInvitationExisting"),
  IdentityErasureCompleted: deletionEmail("accountDeletionStarted"),
  AccountDeletionCompleted: deletionEmail("accountDeleted"),

  ParentInvited: {
    alertTypes: ["parentInvited"],
    seeds: (e) => [seed(e, "parentInvited", { invitationId: e.payload.invitationId }, { accountId: e.payload.accountId, brandId: e.payload.brandId, language: e.payload.language })],
  },

  BillingNoticeDue: {
    alertTypes: BILLING_KINDS,
    seeds: (e) => {
      const { noticeId, kind, amountCents, effectiveOn, accountId, brandId, deadline } = e.payload;
      const subject: NoticeSubject = { billingNoticeId: noticeId, ...(amountCents === undefined ? {} : { amountCents }), ...(effectiveOn === undefined ? {} : { effectiveOn }) };
      return [seed(e, kind, subject, { accountId, brandId, sourceKey: sourceKey.billing(noticeId, kind), deadline: deadline ?? null })];
    },
  },

  // A parent isn't told about their own change.
  AssessmentAdded: { alertTypes: ["testAdded"], seeds: (e) => (e.payload.actor === "child" ? [aboutTest(e, "testAdded")] : []) },
  AssessmentChanged: { alertTypes: ["testChanged"], seeds: (e) => (e.payload.actor === "child" ? [aboutTest(e, "testChanged")] : []) },
  StrategySwitched: { alertTypes: ["strategySwitched"], seeds: (e) => (e.payload.by === "parent" ? [] : [aboutTest(e, "strategySwitched")]) },
  StrategySwitchSuggested: { alertTypes: ["strategySwitchSuggested"], seeds: (e) => [aboutTest(e, "strategySwitchSuggested")] },
  NotEnoughTime: { alertTypes: ["notEnoughTime"], seeds: (e) => [aboutTest(e, "notEnoughTime")] },

  SessionScheduled: {
    alertTypes: ["sessionDue", "sessionDueChild"],
    seeds: (e) => {
      const { childId, sessionId, revision, scheduledAt } = e.payload;
      const subject = { childId, sessionId, sessionRevision: revision };
      return (["sessionDue", "sessionDueChild"] as const).map((type) => seed(e, type, subject, { ...family(e.payload), dueAt: scheduledAt }));
    },
  },
  SessionMissed: { alertTypes: ["sessionMissed"], seeds: (e) => [seed(e, "sessionMissed", { childId: e.payload.childId, sessionId: e.payload.sessionId }, family(e.payload))] },
  SessionCompleted: { alertTypes: ["sessionCompleted"], seeds: (e) => [seed(e, "sessionCompleted", { childId: e.payload.childId, sessionId: e.payload.sessionId }, family(e.payload))] },
  PortionCompleted: { alertTypes: ["portionCompleted"], seeds: (e) => [seed(e, "portionCompleted", { childId: e.payload.childId, portionId: e.payload.portionId }, family(e.payload))] },

  UsageLimitReached: {
    alertTypes: ["usageLimitReached"],
    seeds: (e) => (e.payload.alertsStaff ? [seed(e, "usageLimitReached", { limitSubjectType: e.payload.subjectType, limitSubjectId: e.payload.subjectId, limitKey: e.payload.limitKey })] : []),
  },
  ContentBudgetReached: { alertTypes: ["contentBudgetReached"], seeds: (e) => [seed(e, "contentBudgetReached", { budgetPercent: e.payload.percent })] },
  SourcePipelinePaused: { alertTypes: ["sourcePipelinePaused"], seeds: (e) => [seed(e, "sourcePipelinePaused", { sourceDocumentId: e.payload.sourceDocumentId })] },
  ProblemReportThresholdReached: { alertTypes: ["questionHeld"], seeds: (e) => [seed(e, "questionHeld", { questionId: e.payload.questionId })] },
};

function aboutTest(e: NoticeableEvent & { payload: AboutChild & { assessmentId: string } }, type: AlertType): NoticeSeed {
  return seed(e, type, { childId: e.payload.childId, assessmentId: e.payload.assessmentId }, family(e.payload));
}
