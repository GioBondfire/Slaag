import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import type { Delivery } from "../../../domain/deliveries/delivery.js";
import { type Ctx, type Deps, saveDelivery } from "../../deps.js";
import { finishAddress } from "./finish-address.js";
import { settleKnownAcceptance } from "./known-acceptance.js";
import { recordEmailFeedback } from "./record-email-feedback.js";

const BATCH = 100;

/** Each minute: what to do about deliveries whose worker died, and those nobody knows the outcome of (N6, N23). */
export const resolveUnconfirmed =
  (deps: Deps) =>
  async (input: { actor: Actor }): Promise<number> => {
    requireSystem(input.actor);
    // A report that is already here settles most of them.
    await recordEmailFeedback(deps)(input);
    const ended = await each(deps, (ctx, now) => ctx.repos.notifications.deliveries.lockEndedLeases(now, BATCH), (d, now) => d.leaseEnded(now));
    const waited = await each(deps, (ctx, now) => ctx.repos.notifications.deliveries.lockWaitedOut(now, BATCH), (d, now) => d.resolveUnconfirmed(now, deps.random.next()));
    return ended + waited;
  };

async function each(deps: Deps, find: (ctx: Ctx, now: Date) => Promise<Delivery[]>, change: (d: Delivery, now: Date) => void): Promise<number> {
  let total = 0;
  for (;;) {
    const ids = await deps.uow.run(async (ctx) => {
      const now = deps.clock.now();
      const found = await find(ctx, now);
      for (const d of found) {
        if (await settleKnownAcceptance(ctx, d, now)) continue;
        change(d, now);
        await saveDelivery(ctx, d);
      }
      return found.map((d) => d.id);
    });
    for (const id of ids) await finishAddress(deps, id);
    total += ids.length;
    if (ids.length < BATCH) return total;
  }
}
