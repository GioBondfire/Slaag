import type { SignInScope } from "../contract/principal.js";

export type { SignInScope };

export function sameScope(a: SignInScope, b: SignInScope): boolean {
  if (a.app !== b.app) return false;
  return a.app === "backOffice" || b.app === "backOffice" ? true : a.brand === b.brand;
}

export const scopeBrand = (s: SignInScope): string | null => (s.app === "backOffice" ? null : s.brand);
