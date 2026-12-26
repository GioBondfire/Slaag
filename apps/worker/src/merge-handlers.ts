import type { DeliveredEventHandler } from "@slaag/core/shared/adapters";

type Handlers = Record<string, DeliveredEventHandler[]>;

/** Every context's handlers in one table; two contexts may listen to the same event. */
export function mergeHandlers(...all: Handlers[]): Handlers {
  const merged: Handlers = {};
  for (const handlers of all) for (const [type, list] of Object.entries(handlers)) merged[type] = [...(merged[type] ?? []), ...list];
  return merged;
}
