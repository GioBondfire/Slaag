import type { AlertType, Channel, Lane } from "../../domain/contract/alert-types.js";

/** Time that never jumps, for "how long have I been busy" (N23). Milliseconds. */
export interface SteadyClock {
  now(): number;
}

/** Switches a lane or an alert type off without a deploy. */
export interface NotificationSwitches {
  isOff(what: { lane: Lane; alertType: AlertType }): Promise<boolean>;
}

/** Numbers for monitoring, which raises the alarms: Notifications never reports on itself (N20, N30). */
export interface SendingMetrics {
  /** From the server learning of the event to the provider accepting the message. */
  accepted(m: { alertType: AlertType; channel: Channel; lane: Lane; afterMs: number }): void;
  notSent(m: { alertType: AlertType; channel: Channel; lane: Lane; reason: string }): void;
}

/** For the operator. Never pass an address, link, name or an error's own text: it can quote any of them. */
export interface NotificationsLog {
  problem(what: string, about: Record<string, string | number | null>): void;
}

/** A failure's class only. Database and provider errors quote their input. */
export const errorName = (err: unknown): string => (err instanceof Error ? err.name : typeof err);
