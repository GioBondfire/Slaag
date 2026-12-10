import { EditAnchorInput, EditFactCoreInput, EditLinksInput, MergeFactsInput, RetireFactInput, SplitFactInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › facts: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const editFactCoreFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(EditFactCoreInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.editFactCore({ ...data, actor: context.actor })));

export const editAnchorFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(EditAnchorInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.editAnchor({ ...data, actor: context.actor })));

export const editLinksFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(EditLinksInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.editLinks({ ...data, actor: context.actor })));

export const mergeFactsFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(MergeFactsInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.mergeFacts({ ...data, actor: context.actor })));

export const splitFactFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(SplitFactInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.splitFact({ ...data, actor: context.actor })));

export const retireFactFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(RetireFactInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.retireFact({ ...data, actor: context.actor })));
