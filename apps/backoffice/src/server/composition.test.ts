import { generateKeyPairSync, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getDeps, getIdentity } from "./composition.js";

const key32 = () => randomBytes(32).toString("base64");
const env = {
  DATABASE_URL: "postgres://nobody@localhost:1/none",
  IDENTITY_HASH_KEY: key32(),
  IDENTITY_SEAL_KEY: key32(),
  IDENTITY_SIGN_IN_SECRET: key32(),
  IDENTITY_SIGNING_KEYS: JSON.stringify([{ id: "k", state: "current", since: new Date().toISOString(), privateJwk: generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }) }]),
  NOTIFICATIONS_HASH_KEY: key32(),
  IDENTITY_SITES: JSON.stringify({ brands: {}, backOffice: { origin: "https://office.test/" } }),
} as unknown as NodeJS.ProcessEnv;

describe("the back office's composition", () => {
  it("starts from its environment alone; a wrong setting is not remembered", async () => {
    await expect(getIdentity({ ...env, IDENTITY_HASH_KEY: "short" })).rejects.toThrow("IDENTITY_HASH_KEY");
    const identity = await getIdentity(env);
    expect(identity.origin).toBe("https://office.test");
    expect(identity.hasGoogle).toBe(false);
    // Only what the back office may do: nothing here registers children or hands over apps.
    expect(Object.keys(identity).sort()).toEqual(["forBackOffice", "forBackOfficeResolver", "hasGoogle", "notifications", "origin", "signIn", "trustedProxyHops"]);
    expect(getDeps(env).content).toBeDefined();
  });
});
