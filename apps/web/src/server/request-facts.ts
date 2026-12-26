import type { WebDeps } from "./composition.js";
import { EdgeRefusal } from "./errors.js";

/** The brand comes from the domain (AC-B2). An unknown domain gets nothing. */
export function brandOf(request: Request, deps: Pick<WebDeps, "sites">): { brandId: string; origin: string } {
  const host = request.headers.get("host") ?? new URL(request.url).host;
  for (const [brandId, { origin }] of deps.sites.brands) if (new URL(origin).host === host.toLowerCase()) return { brandId, origin };
  throw new EdgeRefusal("error.not_found", 404);
}

/**
 * The client's address as our own proxies saw it (I66): each appends the address it got the request
 * from, so the last `hops` entries are ours and anything before them is whatever the client sent.
 * If it is missing everybody shares one counter, which refuses too much rather than too little.
 */
export function clientAddress(request: Request, hops: number): string {
  const seen = (request.headers.get("x-forwarded-for") ?? "").split(",").map((a) => a.trim());
  return (hops > 0 && seen.at(-hops)) || "unknown";
}

/** Changes only from the site's own pages (I53). A browser sends Origin with every POST. */
export function requireOwnOrigin(request: Request, origin: string): void {
  if (request.method !== "POST" || request.headers.get("origin") !== origin) throw new EdgeRefusal("error.not_authorised", 403);
}

export const languageOf = (request: Request): string => (/(?:^|;\s*)PARAGLIDE_LOCALE=(\w+)/.exec(request.headers.get("cookie") ?? "")?.[1] === "en" ? "en" : "af");
