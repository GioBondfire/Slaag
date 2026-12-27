import { DeliveryHistoryInput, FailedEssentialsInput, SendAgainInput, UnblockAddressInput } from "@slaag/contracts/notifications";
import { createServerFn } from "@tanstack/react-start";
import { getIdentity } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// System administrators only: Notifications checks that itself. No answer holds a text, address or link.

export const deliveryHistoryFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(DeliveryHistoryInput)
  .handler(async ({ data, context }) => call(async () => (await getIdentity()).notifications.deliveryHistory({ ...data, actor: context.actor })));

export const failedEssentialsFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(FailedEssentialsInput)
  .handler(async ({ data, context }) => call(async () => (await getIdentity()).notifications.failedEssentials({ ...data, actor: context.actor })));

export const sendAgainFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(SendAgainInput)
  .handler(async ({ data, context }) => call(async () => (await getIdentity()).notifications.sendAgain({ ...data, actor: context.actor })));

export const unblockAddressFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(UnblockAddressInput)
  .handler(async ({ data, context }) => call(async () => (await getIdentity()).notifications.unblockAddress({ ...data, actor: context.actor })));
