import { FilterInput, ItemHistoryInput, TraceabilityInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › reports: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const coverageFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(FilterInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.coverage({ ...data, actor: context.actor })));

export const spotCheckErrorRatesFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(FilterInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.spotCheckErrorRates({ ...data, actor: context.actor })));

export const generationRunLogFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(FilterInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.generationRunLog({ ...data, actor: context.actor })));

export const itemHistoryFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(ItemHistoryInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.itemHistory({ ...data, actor: context.actor })));

export const traceabilityFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(TraceabilityInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.traceability({ ...data, actor: context.actor })));
