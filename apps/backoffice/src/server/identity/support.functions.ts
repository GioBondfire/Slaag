import { SupportUserLookupInput, UnlinkDeviceRequest } from "@slaag/contracts/identity";
import { createServerFn } from "@tanstack/react-start";
import { getIdentity } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

/** A POST although it only reads: an email address must not end up in a URL or an access log. */
export const supportUserLookupFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(SupportUserLookupInput)
  .handler(async ({ data, context }) => call(async () => (await getIdentity()).forBackOffice.supportUserLookup({ ...data, actor: context.actor })));

export const supportUnlinkDeviceFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(UnlinkDeviceRequest)
  .handler(async ({ data, context }) => call(async () => (await getIdentity()).forBackOffice.unlinkDevice({ ...data, actor: context.actor })));
