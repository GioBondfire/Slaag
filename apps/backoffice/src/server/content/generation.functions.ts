import { GenerationInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › generation: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const previewGenerationFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(GenerationInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.previewGeneration({ ...data, actor: context.actor })));

export const startGenerationRunFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(GenerationInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.startGenerationRun({ ...data, actor: context.actor })));
