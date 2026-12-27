import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { NotificationsForWorker } from "../../../public/for-worker.js";

/** Each minute: applies the email provider's reports, then settles what nobody knew the outcome of. */
export const SETTLE_DELIVERIES_JOB = "notifications.settle-deliveries";
export const settleDeliveriesJob = (forWorker: NotificationsForWorker) => async () => forWorker.resolveUnconfirmed({ actor: SYSTEM("notifications-settle") });

export const PURGE_NOTIFICATIONS_JOB = "notifications.purge";
export const purgeNotificationsJob = (forWorker: NotificationsForWorker) => async () => forWorker.purgeOldRecords({ actor: SYSTEM("notifications-purge") });

/** Runs each hour on Sunday and Monday, so a missed start is caught up; outside Sunday 18:00 to Monday 12:00 it does nothing. */
export const WEEKLY_DIGEST_JOB = "notifications.weekly-digest";
export const weeklyDigestJob = (forWorker: NotificationsForWorker) => async () => forWorker.startWeeklyDigest({ actor: SYSTEM("notifications-digest") });
