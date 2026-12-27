import type { Actor } from "../../shared/kernel/actor.js";
import type { AlertType, Channel } from "../domain/contract/alert-types.js";

export interface NotificationPreferences {
  /** Every type a parent may mute, with only the channels it uses. */
  alerts: { alertType: AlertType; channels: { channel: Channel; muted: boolean }[] }[];
  /** Whether a phone of theirs receives push. */
  hasPhone: boolean;
  /** Email to their address keeps coming back, or they reported it as spam. */
  emailBlocked: boolean;
}

/** The signed-in parent's own preferences in this brand. */
export interface NotificationsForParentScreens {
  getPreferences(actor: Actor): Promise<NotificationPreferences>;
  setMute(input: { actor: Actor; alertType: AlertType; channel: Channel; muted: boolean }): Promise<void>;
}
