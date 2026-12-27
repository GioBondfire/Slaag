import { z } from "zod";
import { AccessGrant } from "./linking.js";
import { LOCAL_DATA_ACTION, NotLinked, Unavailable } from "./outcomes.js";

const Id = z.string().min(1).max(200);
const Time = z.iso.datetime();

/** Re-signed at every renewal: always keep the newest. In a cookie, so absent here, on the web. */
const HandOverGrant = z.object({ handOverToken: z.string().optional().describe("Android only"), handOverExpiresAt: Time.nullable() });

export const HandOverRequest = z.object({
  endParentSignIn: z.boolean().optional().describe("Android: true on a phone without a screen lock, where the parent's token can't be locked away"),
});
export const HandOverResponse = z.object({ outcome: z.literal("handedOver"), parentSignInEnded: z.boolean(), ...HandOverGrant.shape });

export const RenewHandOverRequest = z.object({ childId: Id });
export const RenewHandOverResponse = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("renewed"), ...AccessGrant.shape, ...HandOverGrant.shape }),
  z
    .object({ outcome: z.literal("suspended"), localDataAction: z.literal(LOCAL_DATA_ACTION.suspended), ...AccessGrant.shape, ...HandOverGrant.shape })
    .describe("The access token is good only for syncing earlier answers"),
  NotLinked.describe("For this child only. Keep the hand-over token and the other children's data: each child is renewed or refused on their own"),
  Unavailable,
]);

export const ReauthenticateRequest = z.object({ password: z.string().min(1).max(128) });
export const ReauthenticateResponse = z.object({ outcome: z.enum(["confirmed", "notConfirmed", "tryAgainLater"]) });
