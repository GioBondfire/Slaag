import type { Deps } from "../../deps.js";

/** Notifications, once an email is sent or given up for good: its address and link are deleted. */
export const finishDelivery =
  (deps: Deps) =>
  async (deliveryId: string, _result: "sent" | "failedForGood"): Promise<void> =>
    deps.uow.run(({ repos }) => repos.identity.emailDeliveries.delete(deliveryId));
