import type { NotificationSwitches, NotificationsLog, SendingMetrics, SteadyClock } from "../../application/ports/operations.js";
import { ALERT_TYPES, LANES } from "../../domain/contract/alert-types.js";

export const steadyClock: SteadyClock = { now: () => performance.now() };

/** One JSON line per number, for the log-based monitoring in TECH-STACK. IDs and codes only. */
export const logMetrics = (write: (line: string) => void): SendingMetrics => ({
  accepted: (m) => write(JSON.stringify({ metric: "notification.accepted", ...m })),
  notSent: (m) => write(JSON.stringify({ metric: "notification.not_sent", ...m })),
});
export const consoleLog: NotificationsLog = { problem: (what, about) => console.error(`notifications: ${what}`, JSON.stringify(about)) };

/** Lanes and alert types named in `NOTIFICATIONS_SWITCHED_OFF`. Their messages are dropped with a reason, not kept. */
export function switchesFrom(names: readonly string[]): NotificationSwitches {
  const known = new Set<string>([...LANES, ...ALERT_TYPES]);
  const wrong = names.filter((n) => !known.has(n));
  if (wrong.length > 0) throw new Error(`NOTIFICATIONS_SWITCHED_OFF: not a lane or an alert type: ${wrong.join(", ")}`);
  const off = new Set(names);
  return { isOff: async ({ lane, alertType }) => off.has(lane) || off.has(alertType) };
}
