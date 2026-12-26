import { generateKeyPairSync } from "node:crypto";
import type { JWK } from "jose";
import type { SigningKey } from "../adapters/outbound/tokens/jose-token-signer.js";
import type { SigningKeyStatus } from "../domain/tokens/signing-key-policy.js";

export const ed25519Jwk = (): JWK => generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }) as JWK;

export const signingKey = (id: string, status: SigningKeyStatus = { state: "current", since: new Date("2027-01-01T00:00:00Z") }): SigningKey => ({ id, status, privateJwk: ed25519Jwk() });
