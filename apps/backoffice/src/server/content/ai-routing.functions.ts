import { ProviderComparisonInput, RebuildLiveCatalogueInput, SetAiRouteInput, SetShadowRouteInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › ai-routing: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const setAiRouteFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(SetAiRouteInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.setAiRoute({ ...data, actor: context.actor })));

export const setShadowRouteFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(SetShadowRouteInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.setShadowRoute({ ...data, actor: context.actor })));

export const providerComparisonFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(ProviderComparisonInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.providerComparison({ ...data, actor: context.actor })));

export const rebuildLiveCatalogueFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(RebuildLiveCatalogueInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.rebuildLiveCatalogue({ ...data, actor: context.actor })));
