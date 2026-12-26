import { generateKeyPairSync, randomBytes } from "node:crypto";

/**
 * Prints a fresh set of Identity's secrets as environment lines, for development or a first
 * deployment:  pnpm -s --filter @slaag/worker identity-secrets > .env.identity
 * For a rotation take only the new signing key and follow IDENTITY-BUILD.md › Rotating the signing key.
 */
const now = new Date().toISOString();
const signingKey = { id: `k-${now.slice(0, 10)}`, state: "current", since: now, privateJwk: generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }) };

console.log(`IDENTITY_HASH_KEY=${randomBytes(32).toString("base64")}`);
console.log(`IDENTITY_SEAL_KEY=${randomBytes(32).toString("base64")}`);
console.log(`IDENTITY_SIGN_IN_SECRET=${randomBytes(32).toString("base64url")}`);
console.log(`IDENTITY_SIGNING_KEYS='${JSON.stringify([signingKey])}'`);
