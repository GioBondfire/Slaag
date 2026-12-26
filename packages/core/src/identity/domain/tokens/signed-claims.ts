import type { HandOverClaims } from "../hand-over/hand-over-token.js";
import type { ChildAccessClaims } from "./access-token-policy.js";
import type { TokenPurpose } from "./token-purpose.js";

export type SignedClaims = ChildAccessClaims | HandOverClaims;
export type ClaimsOf<P extends TokenPurpose> = Extract<SignedClaims, { purpose: P }>;
export type TokenVerification<P extends TokenPurpose> = { valid: true; claims: ClaimsOf<P> } | { valid: false };
