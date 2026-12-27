import type { NoticeRecord } from "../../public/for-back-office.js";
import type { HistoryEntry } from "../ports/repositories.js";

export const PAGE_SIZE = 50;

export function noticeRecord({ notice, deliveries, omissions, staffActions }: HistoryEntry): NoticeRecord {
  const { id: noticeId, alertType, accountId, brandId, occurredAt, dueAt, deadline, state, dropReason } = notice;
  return {
    noticeId,
    alertType,
    accountId,
    brandId,
    occurredAt,
    dueAt,
    deadline,
    state,
    dropReason,
    deliveries: deliveries.map((d) => ({
      deliveryId: d.id,
      userId: d.recipientKind === "user" ? d.recipientRef : null,
      heldRef: d.recipientKind === "user" ? null : d.recipientRef,
      channel: d.channel,
      state: d.state,
      attempts: d.attempts,
      sentAt: d.sentAt,
      notDelivered: d.notDeliveredAt ? { at: d.notDeliveredAt, reason: d.notDeliveredReason } : null,
      reason: d.dropReason ?? d.failureReason,
      maybeSent: d.maybeSent && d.acceptedAt === null,
    })),
    leftOut: omissions.map(({ userId, channel, reason }) => ({ userId, channel, reason })),
    staffActions: staffActions.map(({ action, staffUserId, reason, outcome, at }) => ({ action, staffUserId, reason, outcome, at })),
  };
}

export const nextCursor = (page: readonly HistoryEntry[]) => {
  const last = page.at(-1)?.notice;
  return last && page.length === PAGE_SIZE ? { createdAt: last.createdAt, id: last.id } : null;
};
