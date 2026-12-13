import { ConfirmStandardTreeInput, RegisterStandardInput, UploadStandardDocumentInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › standards: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const registerStandardFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(RegisterStandardInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.registerStandard({ ...data, actor: context.actor })));

export const uploadStandardDocumentFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(UploadStandardDocumentInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.uploadStandardDocument({ ...data, actor: context.actor })));

export const confirmStandardTreeFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(ConfirmStandardTreeInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.confirmStandardTree({ ...data, actor: context.actor })));
