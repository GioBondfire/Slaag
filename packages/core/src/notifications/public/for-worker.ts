import type { Actor } from "../../shared/kernel/actor.js";
import type { NoticeableEvent, NoticeableEventType } from "../domain/catalogue/event-triggers.js";
import type { AlertType, Lane } from "../domain/contract/alert-types.js";

export interface SendClaim {
  deliveryId: string;
  token: string;
}
type System = { actor: Actor };

/** The event handlers, loops and jobs of `@slaag/core/notifications/worker`. */
export interface NotificationsForWorker {
  /** Alert types whose contexts all exist. */
  isAvailable(type: AlertType): boolean;
  recordNotice<T extends NoticeableEventType>(input: System & { type: T; event: NoticeableEvent<T> }): Promise<void>;
  planDueNotices(input: System & { limit?: number }): Promise<number>;
  startWeeklyDigest(input: System): Promise<{ week: string; accounts: number } | null>;
  claimDueDeliveries(input: System & { lane: Lane; limit: number }): Promise<SendClaim[]>;
  /** Never throws. */
  sendClaimed(claim: SendClaim): Promise<void>;
  sendDueDeliveries(input: System & { lane: Lane; limit?: number }): Promise<number>;
  /** How many sends of a lane may run at once now: 0 while its provider is down. */
  sendingLimit(lane: Lane): number;
  oldestDue(input: System): Promise<Partial<Record<Lane, Date>>>;
  recordEmailFeedback(input: System): Promise<number>;
  resolveUnconfirmed(input: System): Promise<number>;
  purgeOldRecords(input: System): Promise<Record<string, number>>;
  removePushForDevice(input: System & { linkedDeviceId: string }): Promise<void>;
  eraseNotificationData(input: System & { accountId: string; brandId: string; membersLeavingBrand: readonly string[] }): Promise<void>;
  eraseUserNotifications(input: System & { userId: string }): Promise<void>;
}
