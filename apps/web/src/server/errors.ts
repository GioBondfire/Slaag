import { ConcurrencyConflict, DomainError, NotAuthorised, NotFound } from "@slaag/core/shared";

/** A refusal at the edge: an i18n key and an HTTP status. */
export class EdgeRefusal extends Error {
  constructor(
    readonly key: string,
    readonly status: number,
    /** Cookies to send with the refusal. */
    readonly cookies: readonly string[] = [],
  ) {
    super(key);
    this.name = "EdgeRefusal";
  }
}

export const NOT_SIGNED_IN = "error.auth.not_signed_in";

/** What the client may know of an error. Anything unexpected is logged and says nothing. */
export function toRefusal(err: unknown): EdgeRefusal {
  if (err instanceof EdgeRefusal) return err;
  if (err instanceof NotAuthorised) return new EdgeRefusal(err.message, 403);
  if (err instanceof NotFound) return new EdgeRefusal("error.not_found", 404);
  if (err instanceof ConcurrencyConflict) return new EdgeRefusal(err.message, 409);
  if (err instanceof DomainError) return new EdgeRefusal(err.message, 422);
  console.error("web: unexpected error", err);
  return new EdgeRefusal("error.unexpected", 500);
}

export function refusalResponse(err: unknown): Response {
  const { key, status, cookies } = toRefusal(err);
  const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(JSON.stringify({ error: { key } }), { status, headers });
}
