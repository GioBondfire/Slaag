import type { Actor } from "../../shared/kernel/actor.js";
import type { AlertType, Channel } from "../domain/contract/alert-types.js";

/** Where a page ended. Pass it back for the next one. */
export interface HistoryCursor {
  createdAt: Date;
  id: string;
}

/** IDs, times and reasons. Never a text, address, name or link (N34). */
export interface NoticeRecord {
  noticeId: string;
  alertType: AlertType;
  accountId: string | null;
  brandId: string | null;
  occurredAt: Date;
  dueAt: Date;
  /** Payment problems: the parent has to know by then. */
  deadline: Date | null;
  state: "waiting" | "planned" | "dropped";
  dropReason: string | null;
  deliveries: {
    deliveryId: string;
    /** `userId` is null for an address another context holds. */
    userId: string | null;
    heldRef: string | null;
    channel: Channel;
    state: string;
    attempts: number;
    sentAt: Date | null;
    notDelivered: { at: Date; reason: string | null } | null;
    /** Why it wasn't sent. */
    reason: string | null;
    /** An earlier attempt may have arrived: warn before sending again. */
    maybeSent: boolean;
  }[];
  leftOut: { userId: string | null; channel: Channel | null; reason: string }[];
  staffActions: { action: string; staffUserId: string; reason: string; outcome: string; at: Date }[];
}

export type EssentialProblem = "failed" | "unconfirmed" | "bounced" | "blockedAddress" | "noAddress" | "tooLate" | "nobodyToTell" | "deadlineMissed";
export interface FailedEssential extends NoticeRecord {
  problems: EssentialProblem[];
}
export interface HistoryPage<T> {
  items: T[];
  next: HistoryCursor | null;
}

export type SendAgainResult = { queued: true } | { queued: false; reason: string };

/** System administrators only. Every action is recorded with who, when, why and what came of it. */
export interface NotificationsForBackOffice {
  deliveryHistory(input: { actor: Actor; accountId: string; before?: HistoryCursor | null }): Promise<HistoryPage<NoticeRecord>>;
  failedEssentials(input: { actor: Actor; before?: HistoryCursor | null }): Promise<HistoryPage<FailedEssential>>;
  sendAgain(input: { actor: Actor; deliveryId: string; reason: string; confirmedMayRepeat?: boolean }): Promise<SendAgainResult>;
  unblockAddress(input: { actor: Actor; userId: string; reason: string }): Promise<{ outcome: "unblocked" | "wasNotBlocked" | "noAddress" }>;
}
