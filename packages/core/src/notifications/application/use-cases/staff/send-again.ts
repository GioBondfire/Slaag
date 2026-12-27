import { type Actor, requireAdministrator } from "../../../../shared/kernel/actor.js";
import { InvariantViolation, NotFound } from "../../../../shared/kernel/errors.js";
import type { SendAgainResult } from "../../../public/for-back-office.js";
import { type Deps, saveDelivery } from "../../deps.js";
import { settleKnownAcceptance } from "../sending/known-acceptance.js";
import { requireReason } from "./staff-reason.js";

/** A failed essential email goes back in the queue; the send still checks that it is true (N25). Refusals are recorded too. */
export const sendAgain =
  (deps: Deps) =>
  async (input: { actor: Actor; deliveryId: string; reason: string; confirmedMayRepeat?: boolean }): Promise<SendAgainResult> => {
    const { actor, deliveryId } = input;
    requireAdministrator(actor);
    if (actor.kind !== "staff") throw new Error("unreachable");
    const reason = requireReason(input.reason);
    return deps.uow.run(async (ctx) => {
      const { deliveries, staffActions } = ctx.repos.notifications;
      const now = deps.clock.now();
      const delivery = await deliveries.lock(deliveryId);
      if (!delivery) throw new NotFound("Delivery", deliveryId);
      // A report may be waiting in the inbox (N22).
      await settleKnownAcceptance(ctx, delivery, now);
      let result: SendAgainResult = { queued: true };
      try {
        delivery.sendAgain(now, input.confirmedMayRepeat ?? false);
        await saveDelivery(ctx, delivery);
      } catch (err) {
        if (!(err instanceof InvariantViolation)) throw err;
        result = { queued: false, reason: err.key };
      }
      await staffActions.add({ id: deps.ids.next("nact"), action: "sendAgain", deliveryId, userId: null, staffUserId: actor.userId, reason, outcome: result.queued ? "queued" : result.reason, at: now });
      return result;
    });
  };
