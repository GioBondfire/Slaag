import type { ContentApplication } from "../../../application/content-application.js";
import type { ContentEventType } from "../../../domain/events.js";
import { onCatalogueChange } from "./on-catalogue-change.js";
import { onGenerationRunCompleted } from "./on-generation-run-completed.js";
import { onIndexTreeConfirmed } from "./on-index-tree-confirmed.js";
import { onLineage } from "./on-lineage.js";
import { onPipelineProgress } from "./on-pipeline-progress.js";
import type { ContentEventHandler, ContentEventHandlers } from "./types.js";

export type { ContentEventHandler, ContentEventHandlers } from "./types.js";

/** Every Content event handler, merged per event type; apps/worker subscribes them to the outbox relay. */
export function contentEventHandlers(content: ContentApplication): ContentEventHandlers {
  const merged: Record<string, ContentEventHandler[]> = {};
  for (const factory of [onPipelineProgress, onIndexTreeConfirmed, onGenerationRunCompleted, onLineage, onCatalogueChange]) {
    for (const [type, handlers] of Object.entries(factory(content))) {
      merged[type] = [...(merged[type] ?? []), ...((handlers ?? []) as ContentEventHandler[])];
    }
  }
  return merged as ContentEventHandlers;
}

export const CONTENT_EVENT_TYPES = (content: ContentApplication): ContentEventType[] => Object.keys(contentEventHandlers(content)) as ContentEventType[];
