import { BrandContentInput, BrandLicenceInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › licensing: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const grantBrandContentLicenceFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(BrandLicenceInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.grantBrandContentLicence({ ...data, actor: context.actor })));

export const revokeBrandContentLicenceFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(BrandLicenceInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.revokeBrandContentLicence({ ...data, actor: context.actor })));

export const brandContentFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(BrandContentInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.brandContent({ ...data, actor: context.actor })));
