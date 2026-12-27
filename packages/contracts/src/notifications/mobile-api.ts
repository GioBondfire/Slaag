import { z } from "zod";
import { PreferencesResponse, SetMuteRequest, SetMuteResponse } from "./preferences.js";
import { RegisterPushRequest, RegisterPushResponse, UnregisterPushRequest, UnregisterPushResponse } from "./push-registration.js";

export const MOBILE_NOTIFICATIONS_BASE = "/api/mobile/v1/notifications";

/** Notifications' operations of the mobile API. `credential`: who may call it; a child calls with the access token. */
export const mobileNotificationsOperations = {
  preferences: { credential: ["parent"], request: z.object({}), response: PreferencesResponse },
  "set-mute": { credential: ["parent"], request: SetMuteRequest, response: SetMuteResponse },
  "register-push": { credential: ["parent", "child"], request: RegisterPushRequest, response: RegisterPushResponse },
  "unregister-push": { credential: ["parent", "child"], request: UnregisterPushRequest, response: UnregisterPushResponse },
} as const satisfies Record<string, { credential: readonly ("parent" | "child")[]; request: z.ZodType; response: z.ZodType }>;

export type MobileNotificationsOperation = keyof typeof mobileNotificationsOperations;
