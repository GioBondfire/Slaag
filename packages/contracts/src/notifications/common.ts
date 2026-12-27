import { z } from "zod";

/** Every alert a parent may mute (AC-O5). A test compares it with Notifications' own catalogue. */
export const MutableAlertType = z.enum([
  "testAdded",
  "testChanged",
  "sessionDue",
  "sessionMissed",
  "sessionCompleted",
  "portionCompleted",
  "strategySwitched",
  "strategySwitchSuggested",
  "notEnoughTime",
  "weeklyDigest",
]);
export const NotificationChannel = z.enum(["email", "push"]);
