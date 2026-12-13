/** A fact that happened in a context (shared kernel: the domain raises them). */
export interface DomainEvent<T extends string = string, P = unknown> {
  readonly type: T;
  readonly occurredAt: Date;
  readonly payload: P;
}
