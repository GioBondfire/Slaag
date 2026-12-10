/**
 * A domain event. Created by the domain (pure: `occurredAt` is passed in);
 * the publisher assigns the delivery ID when it writes the event to the outbox.
 */
import type { DomainEvent } from "../kernel/domain-event.js";

export type { DomainEvent };

/** A domain event as delivered to handlers: with its outbox ID, the idempotency key. */
export interface DeliveredEvent<T extends string = string, P = unknown> extends DomainEvent<T, P> {
  readonly eventId: string;
}

/**
 * Publishes events inside the current transaction (transactional outbox).
 * Promise: an event is stored only if the surrounding unit of work commits,
 * and is then delivered at least once.
 */
export interface EventPublisher {
  publish(events: readonly DomainEvent[]): Promise<void>;
}
