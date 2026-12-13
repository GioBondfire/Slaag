import type { DomainEvent } from "../ports/event-publisher.js";

/**
 * Base for every aggregate root. State is a plain, serialisable object (what the repository
 * stores); `revision` is the persisted version used for optimistic concurrency checks.
 * Behaviour records domain events; the use case publishes them after saving.
 */
export abstract class AggregateRoot<S extends { id: string }> {
  private events: DomainEvent[] = [];

  protected constructor(
    protected state: S,
    private persistedRevision: number,
  ) {}

  get id(): S["id"] {
    return this.state.id;
  }

  /** The revision this aggregate was loaded at (0 when new). */
  get storedRevision(): number {
    return this.persistedRevision;
  }

  /** A deep copy of the state, for repositories. */
  snapshot(): S {
    return structuredClone(this.state);
  }

  /** Called by repositories after a successful save. */
  markSaved(revision: number): void {
    this.persistedRevision = revision;
  }

  protected raise(event: DomainEvent): void {
    this.events.push(event);
  }

  pullEvents(): DomainEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }
}
