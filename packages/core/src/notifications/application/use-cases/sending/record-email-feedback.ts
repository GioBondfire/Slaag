import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { blocked } from "../../../domain/email-addresses/blocked-address.js";
import { FEEDBACK_EFFECT } from "../../../domain/email-addresses/feedback-rule.js";
import { type Deps, saveDelivery } from "../../deps.js";
import { finishAddress } from "./finish-address.js";

/**
 * Applies stored reports, whatever state their delivery is in (N22), and blocks addresses. One
 * transaction per report, so a crash leaves the rest for the next run. Returns how many it applied.
 */
export const recordEmailFeedback =
  (deps: Deps) =>
  async (input: { actor: Actor; limit?: number }): Promise<number> => {
    requireSystem(input.actor);
    const limit = input.limit ?? 500;
    let done = 0;
    while (done < limit) {
      const applied = await deps.uow.run(async (ctx) => {
        const { feedback, deliveries, blockedAddresses } = ctx.repos.notifications;
        const [entry] = await feedback.lockUnprocessed(1);
        if (!entry) return null;
        const now = deps.clock.now();
        const effect = FEEDBACK_EFFECT[entry.kind];
        // Gone with an erased account: its address may still have to be blocked.
        const delivery = await deliveries.lock(entry.deliveryId);
        if (delivery) {
          if (effect.accepted) delivery.recordAcceptance(entry.occurredAt, entry.attempt, now);
          if (effect.notDelivered) delivery.recordNonDelivery(entry.occurredAt, entry.reason ?? entry.kind, entry.attempt, now);
          await saveDelivery(ctx, delivery);
        }
        if (effect.blocks && entry.addressHash !== null) await blockedAddresses.save(blocked(await blockedAddresses.find(entry.addressHash), entry.addressHash, effect.blocks, entry.occurredAt));
        await feedback.markProcessed(entry.reportId, now);
        return { deliveryId: delivery?.id ?? null };
      });
      if (!applied) break;
      done++;
      if (applied.deliveryId !== null) await finishAddress(deps, applied.deliveryId);
    }
    return done;
  };
