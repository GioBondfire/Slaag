import {
  notificationsEventHandlers,
  type NotificationsHandlers,
  PURGE_NOTIFICATIONS_JOB,
  purgeNotificationsJob,
  SETTLE_DELIVERIES_JOB,
  type SendingLoops,
  settleDeliveriesJob,
  startSendingLoops,
  WEEKLY_DIGEST_JOB,
  weeklyDigestJob,
} from "@slaag/core/notifications/worker";
import { SYSTEM } from "@slaag/core/shared";
import type { WorkerDeps } from "../composition.js";

type Deps = Pick<WorkerDeps, "jobs" | "notifications">;

/** Notifications' background wiring: its scheduled jobs, and its handlers for the other contexts' events. */
export async function registerNotifications({ jobs, notifications }: Deps): Promise<{ handlers: NotificationsHandlers }> {
  await jobs.handle(SETTLE_DELIVERIES_JOB, settleDeliveriesJob(notifications));
  await jobs.schedule(SETTLE_DELIVERIES_JOB, "* * * * *", {});
  await jobs.handle(PURGE_NOTIFICATIONS_JOB, purgeNotificationsJob(notifications));
  await jobs.schedule(PURGE_NOTIFICATIONS_JOB, "41 3 * * *", {});
  if (notifications.isAvailable("weeklyDigest")) {
    await jobs.handle(WEEKLY_DIGEST_JOB, weeklyDigestJob(notifications));
    // Sunday 18:00 in South Africa is 16:00 UTC, the cron's time.
    await jobs.schedule(WEEKLY_DIGEST_JOB, "0 * * * 0,1", {});
  }
  return { handlers: notificationsEventHandlers(notifications) };
}

const REPORT_EVERY_MS = 60_000;

/** The planning and sending loops, and a health line each minute for monitoring, which raises the alarms (N20, N30). */
export function startNotifications({ notifications }: Pick<Deps, "notifications">): SendingLoops {
  const loops = startSendingLoops(notifications, (what, error) => console.error(`notifications: ${what}: ${error}`));
  const timer = setInterval(async () => {
    const now = Date.now();
    const since = (at: number) => Math.round((now - at) / 1000);
    try {
      const oldest = await notifications.oldestDue({ actor: SYSTEM("notifications-health") });
      console.log(
        JSON.stringify({
          metric: "notification.health",
          loopSilentSeconds: Object.fromEntries(Object.entries(loops.heartbeats()).map(([name, at]) => [name, since(at)])),
          oldestDueSeconds: Object.fromEntries(Object.entries(oldest).map(([lane, at]) => [lane, since(at.getTime())])),
        }),
      );
    } catch (err) {
      console.error("notifications: health report failed:", err instanceof Error ? err.name : typeof err);
    }
  }, REPORT_EVERY_MS);
  return {
    ...loops,
    async stop() {
      clearInterval(timer);
      await loops.stop();
    },
  };
}
