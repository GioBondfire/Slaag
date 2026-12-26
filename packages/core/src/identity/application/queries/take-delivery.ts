import type { TakenDelivery } from "../../domain/contract/taken-delivery.js";
import type { Deps } from "../deps.js";

/**
 * Notifications, just before sending (I63). `send: false` when the email is pointless or harmful by
 * now: sent, expired, replaced by a newer link, or the User is erased. Can be taken again after a
 * failed attempt; `finishDelivery` ends it.
 */
export const takeDelivery =
  (deps: Deps) =>
  async (deliveryId: string): Promise<TakenDelivery> => {
    const found = await deps.uow.run(async ({ repos }) => {
      const delivery = await repos.identity.emailDeliveries.find(deliveryId);
      return delivery ? { delivery, user: await repos.identity.users.find(delivery.userId) } : null;
    });
    if (!found || found.delivery.expiresAt <= deps.clock.now()) return { send: false };
    const { delivery, user } = found;
    if (delivery.kind !== "accountDeleted" && (!user || user.isErased)) return { send: false };
    return {
      send: true,
      kind: delivery.kind,
      recipient: deps.sealer.open(delivery.recipientSealed, `${delivery.id}:recipient`),
      link: delivery.linkSealed === null ? null : deps.sealer.open(delivery.linkSealed, `${delivery.id}:link`),
      brandId: delivery.brandId,
      language: delivery.language,
    };
  };
