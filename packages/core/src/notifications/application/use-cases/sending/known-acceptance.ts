import type { Delivery } from "../../../domain/deliveries/delivery.js";
import { type Ctx, saveDelivery } from "../../deps.js";

/**
 * Looks for an acceptance the provider has already reported, also one still unprocessed in the inbox,
 * and settles the delivery as sent if there is one. Runs under the delivery's row lock, before every
 * claim, retry and resend (N22).
 */
export async function settleKnownAcceptance(ctx: Ctx, delivery: Delivery, now: Date): Promise<boolean> {
  if (delivery.attempts === 0 && !delivery.acceptedAt) return false;
  const found = delivery.acceptedAt ? { at: delivery.acceptedAt, attempt: null } : await ctx.repos.notifications.feedback.acceptanceOf(delivery.id);
  if (!found) return false;
  delivery.recordAcceptance(found.at, found.attempt, now);
  await saveDelivery(ctx, delivery);
  return true;
}
