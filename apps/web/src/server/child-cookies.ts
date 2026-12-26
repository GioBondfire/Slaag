/**
 * A child's credentials in the browser: both httpOnly, only over HTTPS. The access token is Strict;
 * the hand-over token is Lax, so a link into the site still opens in child mode, not signed out.
 */
const NAMES = { access: "slaag-child", handOver: "slaag-hand-over" } as const;
type Kind = keyof typeof NAMES;

/** `__Host-`: the browser accepts it only from this exact host, over HTTPS. Plain HTTP is for development. */
const nameOf = (kind: Kind, origin: string) => `${origin.startsWith("https://") ? "__Host-" : ""}${NAMES[kind]}`;

export function childCookie(kind: Kind, origin: string, value: string, expiresAt: Date): string {
  const secure = origin.startsWith("https://") ? "; Secure" : "";
  return `${nameOf(kind, origin)}=${value}; Path=/; HttpOnly; SameSite=${kind === "access" ? "Strict" : "Lax"}${secure}; Expires=${expiresAt.toUTCString()}`;
}

export const clearChildCookie = (kind: Kind, origin: string): string => childCookie(kind, origin, "", new Date(0));
export const clearChildCookies = (origin: string): string[] => [clearChildCookie("access", origin), clearChildCookie("handOver", origin)];

export function readChildCookies(request: Request, origin: string): { childAccessToken?: string; handOverToken?: string } {
  const cookies = new Map((request.headers.get("cookie") ?? "").split(/;\s*/).map((c) => [c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1)] as const));
  const childAccessToken = cookies.get(nameOf("access", origin));
  const handOverToken = cookies.get(nameOf("handOver", origin));
  return { ...(childAccessToken ? { childAccessToken } : {}), ...(handOverToken ? { handOverToken } : {}) };
}
