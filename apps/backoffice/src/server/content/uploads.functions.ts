import { AssignPageNumberInput, RegisterUploadInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › uploads: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const registerUploadFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(RegisterUploadInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.registerUpload({ ...data, actor: context.actor })));

export const assignPageNumberFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(AssignPageNumberInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.assignPageNumber({ ...data, actor: context.actor })));
