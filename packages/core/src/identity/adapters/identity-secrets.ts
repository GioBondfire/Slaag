import { z } from "zod";
import type { SigningKey } from "./outbound/tokens/jose-token-signer.js";

/** Identity's runtime secrets (I45). Never in the database, the repository or a log. */
export interface IdentitySecrets {
  /** Hashes link codes, challenges and addresses. */
  hashKey: Buffer;
  /** Encrypts waiting emails. */
  sealKey: Buffer;
  /** The sign-in provider's master secret. */
  signInSecret: string;
  signingKeys: readonly SigningKey[];
}

const key32 = z
  .string()
  .transform((s) => Buffer.from(s, "base64"))
  .refine((b) => b.length === 32, "must be 32 bytes in base64");

const SigningKeys = z.array(
  z.object({
    id: z.string().min(1),
    state: z.enum(["verifyOnly", "current", "retiring"]),
    /** `current`: since when. `retiring`: when it stopped being current. */
    since: z.iso.datetime().optional(),
    privateJwk: z.looseObject({ kty: z.literal("OKP"), crv: z.literal("Ed25519"), x: z.string(), d: z.string() }),
  }),
);

const Env = z.object({
  IDENTITY_HASH_KEY: key32,
  IDENTITY_SEAL_KEY: key32,
  IDENTITY_SIGN_IN_SECRET: z.string().min(32),
  IDENTITY_SIGNING_KEYS: z.string(),
});

/** Reads and checks them at startup. Errors name the variable, never its value. */
export function readIdentitySecrets(env: NodeJS.ProcessEnv): IdentitySecrets {
  const parsed = Env.safeParse(env);
  if (!parsed.success) throw new Error(`identity secrets: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.code === "invalid_type" ? "is missing" : i.message}`).join("; ")}`);
  let raw: unknown;
  try {
    raw = JSON.parse(parsed.data.IDENTITY_SIGNING_KEYS);
  } catch {
    throw new Error("identity secrets: IDENTITY_SIGNING_KEYS is not JSON");
  }
  const keys = SigningKeys.safeParse(raw);
  if (!keys.success) throw new Error(`identity secrets: IDENTITY_SIGNING_KEYS is not a key set (${keys.error.issues.map((i) => i.path.join(".")).join(", ")})`);
  return {
    hashKey: parsed.data.IDENTITY_HASH_KEY,
    sealKey: parsed.data.IDENTITY_SEAL_KEY,
    signInSecret: parsed.data.IDENTITY_SIGN_IN_SECRET,
    signingKeys: keys.data.map(({ id, state, since, privateJwk }) => {
      if (state === "verifyOnly") return { id, status: { state }, privateJwk };
      if (!since) throw new Error(`identity secrets: signing key ${id} is ${state} and needs "since"`);
      return { id, status: state === "current" ? { state, since: new Date(since) } : { state, retiredAt: new Date(since) }, privateJwk };
    }),
  };
}
