import { ConcurrencyConflict, DomainError, InvariantViolation, NotAuthorised, NotFound } from "@slaag/core/shared";
import { createServerOnlyFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";

/** Server-only: the Start compiler strips this (and the server import) from the client bundle. */
const setStatus = createServerOnlyFn((code: number) => setResponseStatus(code));

/** A refusal or failure the client may see: an i18n key and an HTTP status. */
export class ClientError extends Error {
  constructor(
    key: string,
    readonly status: number,
  ) {
    super(key);
    this.name = "ClientError";
  }
}

/** The i18n keys of refusals; the error page shows "no access" for these. */
export const NOT_SIGNED_IN = "error.auth.not_signed_in";
export const SIGN_IN_NOT_CONFIGURED = "error.auth.not_configured";

/** Maps domain errors to an HTTP status and an i18n key the UI can show. */
export function toClientError(err: unknown): { code: number; key: string; details?: Record<string, unknown> } {
  if (err instanceof ClientError) return { code: err.status, key: err.message };
  if (err instanceof NotAuthorised) return { code: 403, key: err.message };
  if (err instanceof NotFound) return { code: 404, key: err.message };
  if (err instanceof ConcurrencyConflict) return { code: 409, key: err.message };
  if (err instanceof InvariantViolation || err instanceof DomainError) return { code: 422, key: err.message };
  return { code: 500, key: "error.unexpected" };
}

/**
 * Rethrows an error as a plain, serialisable ClientError and sets the response status, so a page
 * whose loader is refused is answered with 401/403/404… rather than 500. Unexpected errors pass
 * through unchanged (500).
 */
export function rethrowForClient(err: unknown): never {
  const e = toClientError(err);
  if (e.code === 500) throw err;
  setStatus(e.code);
  throw new ClientError(e.key, e.code);
}

/** Runs a use case and rethrows domain errors for the client. */
export async function call<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    return rethrowForClient(err);
  }
}
