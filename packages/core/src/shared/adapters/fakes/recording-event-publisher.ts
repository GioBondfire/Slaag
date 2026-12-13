import type { DeliveredEvent, DomainEvent, EventPublisher } from "../../ports/event-publisher.js";

/** Records published events; `delivered` holds them with outbox-style IDs after commit. */
export class RecordingEventPublisher implements EventPublisher {
  readonly delivered: DeliveredEvent[] = [];
  private seq = 0;

  async publish(events: readonly DomainEvent[]): Promise<void> {
    for (const e of events) this.delivered.push({ ...e, eventId: `evt_${++this.seq}` });
  }

  ofType<P = unknown>(type: string): DeliveredEvent<string, P>[] {
    return this.delivered.filter((e) => e.type === type) as DeliveredEvent<string, P>[];
  }

  types(): string[] {
    return this.delivered.map((e) => e.type);
  }

  clear(): void {
    this.delivered.length = 0;
  }
}
