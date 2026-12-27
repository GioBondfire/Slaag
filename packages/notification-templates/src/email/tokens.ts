import { slaagEmailTokens } from "@slaag/brands/slaag.email";

/** Widened from the generated literal types, so every brand's tokens fit. */
type Wide<T> = T extends string ? string : T extends number ? number : { readonly [K in keyof T]: Wide<T[K]> };
export type EmailTokens = Wide<typeof slaagEmailTokens>;

const BRANDS: Record<string, EmailTokens> = { slaag: slaagEmailTokens };

/** Staff emails have no brand: the same calm layout under a neutral name. */
export function tokensOf(brandId: string | null): EmailTokens {
  const tokens = brandId === null ? slaagEmailTokens : BRANDS[brandId];
  if (!tokens) throw new Error(`no email design for brand ${brandId}: run pnpm brands:build and add it to tokens.ts`);
  return tokens;
}
