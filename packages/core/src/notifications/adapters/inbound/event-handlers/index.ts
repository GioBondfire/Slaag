import { z } from "zod";
import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { DeliveredEvent } from "../../../../shared/ports/event-publisher.js";
import { EVENT_TRIGGERS, type NoticeableEvents, type NoticeableEventType } from "../../../domain/catalogue/event-triggers.js";
import type { NotificationsForWorker } from "../../../public/for-worker.js";

const id = z.string().min(1);
const heldEmail = z.object({ deliveryId: id, brandId: id.nullable(), language: id });
const finalDelivery = z.object({ deletionId: id, finalDeliveryId: id.nullable() });
const child = { childId: id, accountId: id, brandId: id };
const test = z.object({ ...child, assessmentId: id });
const by = z.object({ ...test.shape, actor: z.enum(["child", "parent"]) });
const session = z.object({ ...child, sessionId: id });

/** Only the fields we use are read, and checked. The outbox stores JSON, so dates arrive as text. */
const PAYLOADS: { [T in NoticeableEventType]: z.ZodType<NoticeableEvents[T]> } = {
  EmailVerificationRequested: heldEmail,
  ExistingSignInNoticeRequested: heldEmail,
  GoogleSignInNoticeRequested: heldEmail,
  PasswordResetRequested: heldEmail,
  StaffInvited: heldEmail,
  StaffInvitedExisting: heldEmail,
  IdentityErasureCompleted: finalDelivery,

  ParentInvited: z.object({ invitationId: id, accountId: id, brandId: id, language: id }),
  AccountDeletionCompleted: finalDelivery,

  BillingNoticeDue: z.object({
    noticeId: id,
    accountId: id,
    brandId: id,
    kind: z.enum(["paymentOverdue", "subscriptionSuspended", "subscriptionReactivated", "cancellationConfirmed", "feeChanging", "refundIssued"]),
    amountCents: z.int().optional(),
    effectiveOn: z.iso.date().optional(),
    deadline: z.coerce.date().optional(),
  }),

  AssessmentAdded: by,
  AssessmentChanged: by,
  SessionScheduled: z.object({ ...session.shape, revision: z.int(), scheduledAt: z.coerce.date() }),
  SessionMissed: session,
  SessionCompleted: session,
  PortionCompleted: z.object({ ...child, portionId: id }),
  StrategySwitched: z.object({ ...test.shape, by: z.enum(["child", "parent", "replanning"]) }),
  StrategySwitchSuggested: test,
  NotEnoughTime: test,

  UsageLimitReached: z.object({ subjectType: id, subjectId: id, limitKey: id, alertsStaff: z.boolean() }),
  ContentBudgetReached: z.object({ percent: z.number() }),
  SourcePipelinePaused: z.object({ sourceDocumentId: id }),
  ProblemReportThresholdReached: z.object({ questionId: id }),
};

const DeviceRevoked = z.object({ deviceId: id });
const LinkedDeviceDeleted = z.object({ linkId: id });
const UserErased = z.object({ userId: id });
const AccountErasureDue = z.object({ accountId: id, brandId: id, membersLeavingBrand: z.array(id) });

const actor = SYSTEM("notifications-events");
export type NotificationsHandlers = Record<string, ((event: DeliveredEvent) => Promise<void>)[]>;

/**
 * Notifications' handlers for the outbox relay. An event that only leads to alerts whose contexts
 * don't exist yet is not listened to; the four that end something always are.
 */
export function notificationsEventHandlers(forWorker: NotificationsForWorker): NotificationsHandlers {
  const recorders = (Object.keys(EVENT_TRIGGERS) as NoticeableEventType[])
    .filter((type) => EVENT_TRIGGERS[type].alertTypes.some((alert) => forWorker.isAvailable(alert)))
    .map((type) => [type, [recorder(forWorker, type)]] as const);
  return {
    ...Object.fromEntries(recorders),
    DeviceRevoked: [async (e) => forWorker.removePushForDevice({ actor, linkedDeviceId: DeviceRevoked.parse(e.payload).deviceId })],
    LinkedDeviceDeleted: [async (e) => forWorker.removePushForDevice({ actor, linkedDeviceId: LinkedDeviceDeleted.parse(e.payload).linkId })],
    UserErased: [async (e) => forWorker.eraseUserNotifications({ actor, ...UserErased.parse(e.payload) })],
    AccountErasureDue: [async (e) => forWorker.eraseNotificationData({ actor, ...AccountErasureDue.parse(e.payload) })],
  };
}

const recorder =
  <T extends NoticeableEventType>(forWorker: NotificationsForWorker, type: T) =>
  async (e: DeliveredEvent): Promise<void> =>
    forWorker.recordNotice({ actor, type, event: { eventId: e.eventId, occurredAt: e.occurredAt, payload: PAYLOADS[type].parse(e.payload) as NoticeableEvents[T] } });
