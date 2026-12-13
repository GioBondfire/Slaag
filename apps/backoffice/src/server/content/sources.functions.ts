import { EditSeriesInput, IndexTreeInput, MapIndexNodesToStandardInput, RegisterSeriesInput, RegisterSourceDocumentInput, SetSourceOpennessInput, UploadTableOfContentsInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › sources: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const registerSeriesFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(RegisterSeriesInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.registerSeries({ ...data, actor: context.actor })));

export const editSeriesFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(EditSeriesInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.editSeries({ ...data, actor: context.actor })));

export const registerSourceDocumentFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(RegisterSourceDocumentInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.registerSourceDocument({ ...data, actor: context.actor })));

export const setSourceOpennessFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(SetSourceOpennessInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.setSourceOpenness({ ...data, actor: context.actor })));

export const uploadTableOfContentsFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(UploadTableOfContentsInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.uploadTableOfContents({ ...data, actor: context.actor })));

export const confirmIndexTreeFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(IndexTreeInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.confirmIndexTree({ ...data, actor: context.actor })));

export const correctIndexTreeFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(IndexTreeInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.correctIndexTree({ ...data, actor: context.actor })));

export const mapIndexNodesToStandardFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(MapIndexNodesToStandardInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.mapIndexNodesToStandard({ ...data, actor: context.actor })));
