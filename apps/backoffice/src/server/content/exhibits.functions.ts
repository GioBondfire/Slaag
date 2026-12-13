import { EditExhibitInput, FilterInput, StaffMediaUrlInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › exhibits: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const editExhibitFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(EditExhibitInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.editExhibit({ ...data, actor: context.actor })));

export const exhibitsNeedingAlternativesFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(FilterInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.exhibitsNeedingAlternatives({ ...data, actor: context.actor })));

export const staffMediaUrlFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(StaffMediaUrlInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.staffMediaUrl({ ...data, actor: context.actor })));
