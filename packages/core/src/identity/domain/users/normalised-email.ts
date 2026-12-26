import { invariant } from "../../../shared/kernel/errors.js";

export type NormalisedEmail = string & { readonly __brand: "NormalisedEmail" };

/** Trimmed and lower-cased; no provider-specific rewriting of dots or `+` tags. */
export function normaliseEmail(raw: string): NormalisedEmail {
  const email = raw.trim().toLowerCase();
  invariant(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254, "error.email.invalid");
  return email as NormalisedEmail;
}
