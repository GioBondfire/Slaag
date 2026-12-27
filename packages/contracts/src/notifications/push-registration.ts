import { z } from "zod";

const InstallationId = z.string().min(8).max(200).describe("The app's own random ID for this installation");

export const RegisterPushRequest = z.object({
  installationId: InstallationId,
  token: z.string().min(1).max(4096).describe("The FCM registration token"),
  previousToken: z
    .string()
    .min(1)
    .max(4096)
    .optional()
    .describe("After a token change: the token this installation last registered successfully. The others signed in on this phone get the new token only if it is right"),
  allowed: z.boolean().describe("Whether the phone lets the app show notifications"),
});
/** `notNeeded`: child mode on a parent's phone, which the parent's own registration already reaches. */
export const RegisterPushResponse = z.object({ outcome: z.enum(["registered", "notNeeded"]) });
export const UnregisterPushRequest = z.object({ installationId: InstallationId });
export const UnregisterPushResponse = z.object({ outcome: z.literal("removed") });
