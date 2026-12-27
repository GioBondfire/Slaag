import { InvariantViolation } from "../../../shared/kernel/errors.js";
import { ALERT_CATALOGUE } from "../catalogue/alert-catalogue.js";
import type { AlertType, Channel } from "../contract/alert-types.js";

/** One alert a parent switched off on one channel. No record means nothing is muted; it belongs to the person (N9). */
export interface Mute {
  userId: string;
  brandId: string;
  alertType: AlertType;
  channel: Channel;
}

/** Only mutable types, and only on a channel they use. */
export function requireMutable(alertType: AlertType, channel: Channel): void {
  const { mutable, channels } = ALERT_CATALOGUE[alertType];
  if (!mutable || !channels.includes(channel)) throw new InvariantViolation("error.notification.cannot_mute", { alertType, channel });
}
