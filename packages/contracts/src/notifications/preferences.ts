import { z } from "zod";
import { MutableAlertType, NotificationChannel } from "./common.js";

export const PreferencesResponse = z.object({
  /** Each alert lists only the channels it uses. */
  alerts: z.array(z.object({ alertType: MutableAlertType, channels: z.array(z.object({ channel: NotificationChannel, muted: z.boolean() })) })),
  hasPhone: z.boolean(),
  emailBlocked: z.boolean(),
});
export const SetMuteRequest = z.object({ alertType: MutableAlertType, channel: NotificationChannel, muted: z.boolean() });
export const SetMuteResponse = z.object({ outcome: z.literal("saved") });
