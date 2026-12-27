import type { DomainEvent } from "../../../shared/kernel/domain-event.js";

/**
 * The only event Notifications publishes (N24), for Billing alone: what happened to one fee change
 * email. A later fact replaces an earlier one. It names no address and no parent.
 */
export interface FeeChangeNoticeOutcomePayload {
  noticeId: string;
  outcome: "accepted" | "notDelivered";
  /** When it happened, as an ISO timestamp. */
  at: string;
}
export type FeeChangeNoticeOutcome = DomainEvent<"FeeChangeNoticeOutcome", FeeChangeNoticeOutcomePayload>;

export const feeChangeNoticeOutcome = (noticeId: string, outcome: "accepted" | "notDelivered", at: Date, now: Date): FeeChangeNoticeOutcome => ({
  type: "FeeChangeNoticeOutcome",
  occurredAt: now,
  payload: { noticeId, outcome, at: at.toISOString() },
});

/** Outcomes of one notice are delivered in order. */
export const notificationsEventOrderKey = (event: DomainEvent): string => `notifications:notice:${(event.payload as FeeChangeNoticeOutcomePayload).noticeId}`;
