import type { Delivery } from "../../domain/deliveries/delivery.js";
import { NotificationSettings } from "../../domain/notification-settings.js";
import type { Notice } from "../../domain/notices/notice.js";
import { type Ctx, type Deps, saveDelivery } from "../deps.js";
import { type LoadContent, type Loaded, NOT_TRUE } from "./content-loader.js";

/**
 * Two emails to one kept address (N18, N26): "being deleted" first, "deleted" last. The last waits
 * for the first, at most 24 hours; from then on the first is never sent, even if its event is late.
 */
const waitEnds = (last: Notice) => new Date(last.occurredAt.getTime() + NotificationSettings.deletionEmailWait);

const siblings = async (ctx: Ctx, notice: Notice, type: "accountDeletionStarted" | "accountDeleted"): Promise<{ notice: Notice; deliveries: Delivery[] } | null> => {
  const { notices, deliveries } = ctx.repos.notifications;
  const found = await notices.findByHeldDelivery(notice.need("heldDeliveryId"), type);
  return found ? { notice: found, deliveries: await deliveries.ofNotice(found.id) } : null;
};

async function held(deps: Deps, notice: Notice): Promise<Loaded<"accountDeleted">> {
  const taken = await deps.identity.takeDelivery(notice.need("heldDeliveryId"));
  if (!taken.send || taken.kind !== "accountDeleted") return NOT_TRUE;
  const { recipient, brandId, language } = taken;
  return { send: true, email: {}, push: null, opens: null, held: { recipient, brandId, language } };
}

export const deletionStartedContent: LoadContent<"accountDeletionStarted"> = async (deps, notice) => {
  const last = await deps.uow.run((ctx) => siblings(ctx, notice, "accountDeleted"));
  const lastHasGone = last?.deliveries.some((d) => d.stateName !== "pending" && d.stateName !== "preparing") ?? false;
  if (last && (lastHasGone || waitEnds(last.notice) <= deps.clock.now())) return { send: false, reason: "stale" };
  return held(deps, notice);
};

export const accountDeletedContent: LoadContent<"accountDeleted"> = async (deps, notice) => {
  const now = deps.clock.now();
  const later = { send: "later", at: new Date(now.getTime() + NotificationSettings.deletionEmailRecheck) } as const;
  const mayGo = await deps.uow.run(async (ctx) => {
    const { notices, deliveries } = ctx.repos.notifications;
    const first = await siblings(ctx, notice, "accountDeletionStarted");
    const settled = first !== null && !first.notice.isWaiting && first.deliveries.every((d) => d.isFinal);
    if (settled) return true;
    if (waitEnds(notice) > now) return false;
    // Too late for the first. Its event may even still come: its own loader then sees this one.
    if (!first) return true;
    const waiting = await notices.lock(first.notice.id);
    if (waiting?.isWaiting) {
      waiting.drop("overtaken");
      await notices.save(waiting);
      return true;
    }
    for (const { id } of first.deliveries) {
      const d = await deliveries.lock(id);
      if (!d || d.isFinal) continue;
      if (d.stateName === "dispatching" || d.stateName === "unconfirmed") return false; // it may just have gone out
      d.drop("stale", now);
      await saveDelivery(ctx, d);
    }
    return true;
  });
  return mayGo ? held(deps, notice) : later;
};
