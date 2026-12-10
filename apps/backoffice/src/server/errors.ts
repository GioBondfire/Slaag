import { ConcurrencyConflict, DomainError, InvariantViolation, NotAuthorised, NotFound } from "@slaag/core/shared";

/** Maps domain errors to an HTTP-ish code and an i18n key the UI can show. */
export function toClientError(err: unknown): { code: number; key: string; details?: Record<string, unknown> } {
  if (err instanceof NotAuthorised) return { code: 403, key: err.message };
  if (err instanceof NotFound) return { code: 404, key: err.message };
  if (err instanceof ConcurrencyConflict) return { code: 409, key: err.message };
  if (err instanceof InvariantViolation || err instanceof DomainError) return { code: 422, key: err.message };
  return { code: 500, key: "error.unexpected" };
}

/** Runs a use case and rethrows domain errors as plain, serialisable errors for the client. */
export async function call<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    const e = toClientError(err);
    if (e.code === 500) throw err;
    throw Object.assign(new Error(e.key), { status: e.code });
  }
}
