import { generateKeyPairSync, randomBytes } from "node:crypto";

export const ORIGIN = "https://slaag.test";

/** A complete, throwaway environment for the app's real composition. */
export function testEnv(over: Record<string, string> = {}): NodeJS.ProcessEnv {
  const key = { id: "k1", state: "current", since: new Date().toISOString(), privateJwk: generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }) };
  return {
    DATABASE_URL: process.env.DATABASE_URL ?? "postgres://nobody@localhost:1/none",
    IDENTITY_HASH_KEY: randomBytes(32).toString("base64"),
    IDENTITY_SEAL_KEY: randomBytes(32).toString("base64"),
    IDENTITY_SIGN_IN_SECRET: randomBytes(32).toString("base64"),
    IDENTITY_SIGNING_KEYS: JSON.stringify([key]),
    IDENTITY_SITES: JSON.stringify({ brands: { slaag: { origin: ORIGIN }, ander: { origin: "https://ander.test" } }, backOffice: { origin: "https://office.test" } }),
    NOTIFICATIONS_HASH_KEY: randomBytes(32).toString("base64"),
    ...over,
  } as NodeJS.ProcessEnv;
}
