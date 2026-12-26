import { z } from "zod";
import type { SignInSite } from "./outbound/sign-in-provider/better-auth-sign-in-provider.js";

/** Where people sign in: one site per brand, and the back office. */
export interface IdentitySites {
  brands: ReadonlyMap<string, SignInSite>;
  backOffice: SignInSite;
}

const Site = z.object({
  origin: z.url().transform((u) => new URL(u).origin),
  google: z.object({ clientId: z.string().min(1), clientSecret: z.string().min(1) }).nullable().default(null),
});
const Sites = z.object({ brands: z.record(z.string(), Site), backOffice: Site });

/**
 * From `IDENTITY_SITES` (JSON) until brand records exist:
 * `{"brands":{"slaag":{"origin":"https://…","google":{…}}},"backOffice":{"origin":"https://…"}}`.
 */
export function readIdentitySites(env: NodeJS.ProcessEnv): IdentitySites {
  let raw: unknown;
  try {
    raw = JSON.parse(env.IDENTITY_SITES ?? "");
  } catch {
    throw new Error("IDENTITY_SITES is missing or not JSON");
  }
  const parsed = Sites.safeParse(raw);
  if (!parsed.success) throw new Error(`IDENTITY_SITES: check ${parsed.error.issues.map((i) => i.path.join(".") || "the top level").join(", ")}`);
  return { brands: new Map(Object.entries(parsed.data.brands)), backOffice: parsed.data.backOffice };
}
