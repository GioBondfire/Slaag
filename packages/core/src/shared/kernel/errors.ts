/**
 * Errors carry a message key, never user-facing text (ARCHITECTURE.md › Layer Map:
 * use cases return message keys; presenters localise them).
 */
export class DomainError extends Error {
  constructor(
    readonly key: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(key);
    this.name = new.target.name;
  }
}

/** An aggregate invariant or a precondition of a domain operation was broken. */
export class InvariantViolation extends DomainError {}

/** The actor may not perform this operation. */
export class NotAuthorised extends DomainError {}

/** A referenced aggregate does not exist. */
export class NotFound extends DomainError {
  constructor(kind: string, id: string) {
    super("error.not_found", { kind, id });
  }
}

/** Optimistic version check failed: someone else saved the aggregate first. */
export class ConcurrencyConflict extends DomainError {
  constructor(kind: string, id: string, expected: number, actual: number | undefined) {
    super("error.concurrency_conflict", { kind, id, expected, actual });
  }
}

/** Fail immediately and loudly when an invariant does not hold (design by contract). */
export function invariant(condition: unknown, key: string, details: Record<string, unknown> = {}): asserts condition {
  if (!condition) throw new InvariantViolation(key, details);
}
