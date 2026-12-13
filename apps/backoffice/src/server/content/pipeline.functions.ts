import { PageVersionsActionInput, PipelineStatusInput, PlaceAnchorManuallyInput, SourceDocumentRef, UploadRef, WorkQueueInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › pipeline: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const pipelineStatusFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(PipelineStatusInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.pipelineStatus({ ...data, actor: context.actor })));

export const workQueueFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(WorkQueueInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.workQueue({ ...data, actor: context.actor })));

export const retryFailedStepFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(PageVersionsActionInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.retryFailedStep({ ...data, actor: context.actor })));

export const retryRenderFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(UploadRef)
  .handler(async ({ data, context }) => call(() => getDeps().content.retryRender({ ...data, actor: context.actor })));

export const reextractPagesFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(PageVersionsActionInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.reextractPages({ ...data, actor: context.actor })));

export const resumeSourcePipelineFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(SourceDocumentRef)
  .handler(async ({ data, context }) => call(() => getDeps().content.resumeSourcePipeline({ ...data, actor: context.actor })));

export const placeAnchorManuallyFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(PlaceAnchorManuallyInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.placeAnchorManually({ ...data, actor: context.actor })));
