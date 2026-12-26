import { COMMON_PASSWORDS } from "./common-passwords.js";

export const MIN_PASSWORD_LENGTH = 8;

/** At least 8 characters and not on the common list (I22). Case and trailing digits don't rescue one. */
export function passwordProblem(password: string): "tooShort" | "common" | null {
  if (password.length < MIN_PASSWORD_LENGTH) return "tooShort";
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower) || COMMON_PASSWORDS.has(lower.replace(/[\d!?.@#$*]+$/, ""))) return "common";
  if (/^(.)\1+$/.test(lower)) return "common";
  return null;
}
