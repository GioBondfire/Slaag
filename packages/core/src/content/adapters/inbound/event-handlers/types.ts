import type { DeliveredEvent } from "../../../../shared/ports/event-publisher.js";
import type { ContentApplication } from "../../../application/content-application.js";
import type { ContentEventPayloads, ContentEventType } from "../../../domain/events.js";

/** A framework-free event handler: apps/worker subscribes it to the outbox relay. Idempotent. */
export type ContentEventHandler<T extends ContentEventType = ContentEventType> = (event: DeliveredEvent<T, ContentEventPayloads[T]>) => Promise<void>;

export type ContentEventHandlers = { [T in ContentEventType]?: ContentEventHandler<T>[] };

export type HandlerFactory = (content: ContentApplication) => ContentEventHandlers;
