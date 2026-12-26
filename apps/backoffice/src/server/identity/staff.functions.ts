import { createServerFn } from "@tanstack/react-start";
import { ChangePermissionsInput, InviteStaffInput } from "@slaag/contracts/identity";
import { getIdentity } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Identity › staff: the use case checks that the caller is a system administrator.

export const inviteBackOfficeUserFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(InviteStaffInput)
  .handler(async ({ data, context }) => call(async () => (await getIdentity()).forBackOffice.inviteBackOfficeUser({ ...data, actor: context.actor })));

export const changeBackOfficePermissionsFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(ChangePermissionsInput)
  .handler(async ({ data, context }) => call(async () => (await getIdentity()).forBackOffice.changeBackOfficePermissions({ ...data, actor: context.actor })));
