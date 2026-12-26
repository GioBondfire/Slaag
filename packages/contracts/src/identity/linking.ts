import { z } from "zod";
import { CodeNotValid, TryAgain, Unavailable } from "./outcomes.js";

const Id = z.string().min(1).max(200);
const Time = z.iso.datetime();

/** The child's access token: in the body for Android; in an httpOnly cookie, so absent here, on the web. */
export const AccessGrant = z.object({ accessToken: z.string().optional().describe("Android only"), accessTokenExpiresAt: Time });

export const IssueLinkCodeRequest = z.object({ childId: Id });
export const IssueLinkCodeResponse = z.object({ code: z.string().describe("Shown as XXXX-XXXX"), deepLink: z.url().describe("For the QR code"), expiresAt: Time });

export const RedeemLinkCodeRequest = z.object({
  code: z.string().max(40).describe("As typed; case, spaces and dashes don't matter"),
  installationId: z.uuid().describe("Random, made once per app installation or browser"),
  deviceKey: z.string().max(200).describe("P-256 public key, SubjectPublicKeyInfo DER in base64url. A new key pair for every link"),
  label: z.string().max(200).describe("What the parent sees in the device list"),
});
export const RedeemLinkCodeResponse = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("linked"), linkId: Id, childId: Id, ...AccessGrant.shape }),
  z.object({ outcome: z.literal("alreadyLinked"), linkId: Id, childId: Id }).describe("An earlier attempt succeeded: sign in with a challenge"),
  CodeNotValid,
  TryAgain,
  Unavailable,
]);

export const UnlinkDeviceRequest = z.object({ linkId: Id });
export const UnlinkDeviceResponse = z.object({ outcome: z.literal("unlinked") });

export const LinkedDevice = z.object({
  linkId: Id,
  childId: Id,
  label: z.string(),
  platform: z.enum(["android", "web"]),
  linkedAt: Time,
  linkedBy: Id,
  lastSeenAt: Time.nullable(),
});
export const LinkedDevicesResponse = z.object({ devices: z.array(LinkedDevice) });
