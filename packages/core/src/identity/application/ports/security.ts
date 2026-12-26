import type { SignedClaims, TokenVerification } from "../../domain/tokens/signed-claims.js";
import type { TokenPurpose } from "../../domain/tokens/token-purpose.js";
import type { SigningKeyStatus } from "../../domain/tokens/signing-key-policy.js";
import type { DeviceKey } from "../../domain/devices/device-key.js";

/** Signs and checks child access tokens and hand-over tokens. */
export interface TokenSigner {
  sign(claims: SignedClaims): Promise<string>;
  /** Refuses a bad signature, another purpose or brand, an unknown or retired key, and an expired token. */
  verify<P extends TokenPurpose>(token: string, expected: { purpose: P; brandId: string }): Promise<TokenVerification<P>>;
  /** The key set's IDs and states, never the keys. */
  keys(): readonly { id: string; status: SigningKeyStatus }[];
}

export interface DeviceKeyVerifier {
  /** Whether the key is a real P-256 key (a point on the curve). */
  isUsable(key: DeviceKey): boolean;
  verify(key: DeviceKey, payload: Uint8Array, signature: string): boolean;
}

/** What a hash is for; the same secret hashes differently for each, so one can't stand in for another. */
export type HashPurpose = "linkCode" | "challenge" | "ip" | "installation" | "email";

/** A fast keyed hash for short-lived secrets and for counting addresses without storing them. */
export interface SecretHasher {
  hash(purpose: HashPurpose, value: string): string;
}

/** Cryptographically secure randomness only. */
export interface SecretGenerator {
  linkCode(): string;
  challenge(): string;
}

/** Encrypts what must wait in the database: an email's recipient and link. `context` must match to open. */
export interface SecretSealer {
  seal(plain: string, context: string): string;
  open(sealed: string, context: string): string;
}
