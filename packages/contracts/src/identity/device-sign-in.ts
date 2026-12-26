import { z } from "zod";
import { AccessGrant } from "./linking.js";
import { NotLinked, TryAgain, Unavailable } from "./outcomes.js";

const Id = z.string().min(1).max(200);

export const SignInChallengeRequest = z.object({ linkId: Id });
export const SignInChallengeResponse = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("issued"), challenge: z.string(), payloadVersion: z.int(), expiresAt: z.iso.datetime() }),
  TryAgain,
  Unavailable,
]);

export const DeviceSignInRequest = z.object({
  linkId: Id,
  challenge: z.string().max(200),
  payloadVersion: z.int(),
  signature: z.string().max(200).describe("ECDSA P-256 with SHA-256 over the versioned payload, base64url; DER or raw r||s"),
});
export const DeviceSignInResponse = z.discriminatedUnion("outcome", [z.object({ outcome: z.literal("signedIn"), childId: Id, ...AccessGrant.shape }), NotLinked, TryAgain, Unavailable]);
