import type { AlertType } from "../../../domain/contract/alert-types.js";
import { ALERT_TYPES } from "../../../domain/contract/alert-types.js";
import { ALERT_CATALOGUE } from "../../../domain/catalogue/alert-catalogue.js";
import type { Deps } from "../../deps.js";
import { errorName } from "../../ports/operations.js";

export const TYPES_THAT_FINISH: readonly AlertType[] = ALERT_TYPES.filter((t) => ALERT_CATALOGUE[t].finishesHeldAddress);

/**
 * After a delivery ended for good, however that was learned: Identity may delete the address and link
 * it kept (N22). Runs after the commit; the daily clean-up repeats it if it fails here.
 */
export async function finishAddress(deps: Deps, deliveryId: string): Promise<void> {
  try {
    const due = await deps.uow.run(async ({ repos }) => {
      const delivery = await repos.notifications.deliveries.find(deliveryId);
      if (!delivery?.isFinal || delivery.addressIsFinished) return null;
      const notice = await repos.notifications.notices.find(delivery.noticeId);
      return notice?.definition.finishesHeldAddress ? { ref: delivery.recipient.ref, result: delivery.acceptedAt ? ("sent" as const) : ("failedForGood" as const) } : null;
    });
    if (!due) return;
    await deps.identity.finishDelivery(due.ref, due.result);
    await deps.uow.run(async ({ repos }) => {
      const delivery = await repos.notifications.deliveries.lock(deliveryId);
      if (!delivery) return;
      delivery.markAddressFinished(deps.clock.now());
      await repos.notifications.deliveries.save(delivery);
    });
  } catch (err) {
    deps.log.problem("finishing an address failed", { deliveryId, error: errorName(err) });
  }
}
