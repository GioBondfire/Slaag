/** No 0/O, 1/I/L: easy to read out and type. 31 characters, so 31^8 codes. */
export const LINK_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const LINK_CODE_LENGTH = 8;

/** Shown to the parent as XXXX-XXXX. */
export const formatLinkCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

/** What someone typed or scanned, as the canonical 8 characters; null if it can't be a code. */
export function parseLinkCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== LINK_CODE_LENGTH) return null;
  return [...code].every((c) => LINK_CODE_ALPHABET.includes(c)) ? code : null;
}

/** The QR holds a deep link on the brand's own domain carrying the same code. The code sits in the fragment, which browsers never send to a server. */
export const linkCodeDeepLink = (brandOrigin: string, code: string): string => `${brandOrigin}/link#${formatLinkCode(code)}`;
