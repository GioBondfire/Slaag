import { z } from "zod";
import { DeviceSignInRequest, DeviceSignInResponse, SignInChallengeRequest, SignInChallengeResponse } from "./device-sign-in.js";
import { HandOverRequest, HandOverResponse, ReauthenticateRequest, ReauthenticateResponse, RenewHandOverRequest, RenewHandOverResponse } from "./hand-over.js";
import {
  IssueLinkCodeRequest,
  IssueLinkCodeResponse,
  LinkedDevicesResponse,
  RedeemLinkCodeRequest,
  RedeemLinkCodeResponse,
  UnlinkDeviceRequest,
  UnlinkDeviceResponse,
} from "./linking.js";

export const MOBILE_IDENTITY_BASE = "/api/mobile/v1/identity";

/**
 * Every Identity operation of the mobile API: the route handler, the OpenAPI document and the
 * Android client all come from this one table. `credential` is what `Authorization: Bearer` holds.
 */
export const mobileIdentityOperations = {
  "issue-link-code": { credential: "parent", request: IssueLinkCodeRequest, response: IssueLinkCodeResponse },
  "linked-devices": { credential: "parent", request: z.object({}), response: LinkedDevicesResponse },
  "unlink-device": { credential: "parent", request: UnlinkDeviceRequest, response: UnlinkDeviceResponse },
  "hand-over": { credential: "parent", request: HandOverRequest, response: HandOverResponse },
  reauthenticate: { credential: "parent", request: ReauthenticateRequest, response: ReauthenticateResponse },
  "renew-hand-over": { credential: "handOver", request: RenewHandOverRequest, response: RenewHandOverResponse },
  "redeem-link-code": { credential: "none", request: RedeemLinkCodeRequest, response: RedeemLinkCodeResponse },
  "sign-in-challenge": { credential: "none", request: SignInChallengeRequest, response: SignInChallengeResponse },
  "device-sign-in": { credential: "none", request: DeviceSignInRequest, response: DeviceSignInResponse },
} as const satisfies Record<string, { credential: "parent" | "handOver" | "none"; request: z.ZodType; response: z.ZodType }>;

export type MobileIdentityOperation = keyof typeof mobileIdentityOperations;

/** Every refusal outside the outcomes above. `key` is an i18n message key. */
export const ErrorResponse = z.object({ error: z.object({ key: z.string() }) });

/** Android sends the hand-over token it is about to drop with the parent's new sign-in, so it ends at once. */
export const REPLACED_HAND_OVER_HEADER = "slaag-hand-over";
