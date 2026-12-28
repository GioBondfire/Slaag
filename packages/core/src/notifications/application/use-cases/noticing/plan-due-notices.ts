import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";
import { laneOf, planChannels, rankOf } from "../../../domain/catalogue/channel-plan.js";
import type { Recipient } from "../../../domain/catalogue/audience.js";
import { feeChangeNoticeOutcome } from "../../../domain/contract/events.js";
import { Delivery } from "../../../domain/deliveries/delivery.js";
import { nextReadAt } from "../../../domain/deliveries/retry-policy.js";
import { NotificationSettings } from "../../../domain/notification-settings.js";
import type { Notice, NoticeDropReason } from "../../../domain/notices/notice.js";
import { hasSubscriptionAccess, recipientsOf } from "../../audience-reads.js";
import type { Ctx, Deps } from "../../deps.js";
import { errorName } from "../../ports/operations.js";

/** Due notices → recipients × channels − mutes → deliveries, one transaction per notice. Returns how many it handled. */
export const planDueNotices =
  (deps: Deps) =>
  async (input: { actor: Actor; limit?: number }): Promise<number> => {
    requireSystem(input.actor);
    const ids = await deps.uow.run(({ repos }) => repos.notifications.notices.idsToPlan(deps.clock.now(), input.limit ?? NotificationSettings.planBatch));
    const queue = [...ids];
    const planner = async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) await planOne(deps, id);
    };
    await Promise.all(Array.from({ length: NotificationSettings.planAtOnce }, planner));
    return ids.length;
  };

type Audience = { access: boolean; recipients: Recipient[] };

async function planOne(deps: Deps, noticeId: string): Promise<void> {
  let audience: Audience | null = null;
  try {
    // Other contexts are asked outside the transaction.
    const seen = await deps.uow.run(({ repos }) => repos.notifications.notices.find(noticeId));
    if (!seen?.isWaiting) return;
    if (!seen.isStale(deps.clock.now())) {
      const access = await hasSubscriptionAccess(deps, seen);
      audience = { access, recipients: access ? await recipientsOf(deps, seen) : [] };
    }
    await deps.uow.run((ctx) => savePlan(deps, ctx, noticeId, seen, audience));
  } catch (err) {
    deps.log.problem("planning a notice failed", { noticeId, error: errorName(err) });
    await deps.uow.run(async ({ repos }) => {
      const notice = await repos.notifications.notices.lock(noticeId);
      if (!notice?.isWaiting) return;
      notice.postpone(nextReadAt(notice.planAttempts + 1, deps.clock.now(), deps.random.next()));
      await repos.notifications.notices.save(notice);
    });
  }
}

async function savePlan(deps: Deps, ctx: Ctx, noticeId: string, seen: Notice, audience: Audience | null): Promise<void> {
  const { notices, deliveries, omissions, mutes, registrations, deletedAccounts } = ctx.repos.notifications;
  const { accountId, brandId } = seen;
  let deleted = false;
  if (accountId !== null && brandId !== null) {
    await deletedAccounts.lock(accountId, brandId);
    deleted = await deletedAccounts.isDeleted(accountId, brandId);
  }
  // Another planner, or the erasure, was first.
  const notice = await notices.lock(noticeId);
  if (!notice?.isWaiting) return;
  const now = deps.clock.now();

  const end = async (reason: NoticeDropReason) => {
    notice.drop(reason);
    await notices.save(notice);
    await nobodyWasTold(ctx, notice, now);
  };
  if (deleted) return end("accountDeleted");
  if (!audience || notice.isStale(now)) return end("stale");

  const { definition } = notice;
  const leaveOut = (userId: string | null, channel: "email" | "push" | null, reason: "muted" | "noPhone" | "noAccess" | "nobody") => omissions.add({ noticeId, userId, channel, reason });
  let sent = 0;
  if (!audience.access) await leaveOut(null, null, "noAccess");
  else if (audience.recipients.length === 0) await leaveOut(null, null, "nobody");
  else {
    const userIds = audience.recipients.filter((r) => r.kind === "user").map((r) => r.ref);
    const muted = brandId === null ? [] : await mutes.ofUsers(userIds, brandId);
    const phones = brandId === null || !definition.channels.includes("push") ? [] : (await registrations.ofUsers(userIds, brandId)).filter((p) => p.allowed);
    await inSequence(audience.recipients, async (recipient) => {
      const mutedChannels = new Set(muted.filter((m) => m.userId === recipient.ref && m.alertType === notice.alertType).map((m) => m.channel));
      const plan = planChannels(definition, mutedChannels, phones.filter((p) => p.userId === recipient.ref).map((p) => p.id));
      await inSequence(plan.leftOut, ({ channel, reason }) => leaveOut(recipient.ref, channel, reason));
      await inSequence(plan.send, async ({ channel, pushRegistrationId }) => {
        sent++;
        await deliveries.add(newDelivery(deps, notice, { recipient, channel, pushRegistrationId }, now));
      });
    });
  }
  notice.markPlanned();
  await notices.save(notice);
  if (sent === 0) await nobodyWasTold(ctx, notice, now);
}

export function newDelivery(deps: Deps, notice: Notice, to: { recipient: Recipient; channel: "email" | "push"; pushRegistrationId: string | null }, now: Date): Delivery {
  const { definition } = notice;
  // About 9,000 reminders can fall due in one minute: spread them.
  const isReminder = definition.channels.length === 1 && definition.channels[0] === "push";
  const spread = isReminder ? deps.random.next() * NotificationSettings.reminderSpread : 0;
  return Delivery.create(
    {
      id: deps.ids.next("ndel"),
      noticeId: notice.id,
      alertType: notice.alertType,
      ...to,
      lane: laneOf(definition, to.channel),
      rank: rankOf(definition),
      firstAttemptAt: new Date(Math.max(now.getTime(), notice.dueAt.getTime() + spread)),
      staleAt: notice.staleAt,
      proofFor: notice.alertType === "feeChanging" ? notice.need("billingNoticeId") : null,
    },
    now,
  );
}

/** Without a delivery there is no one to report the missing proof but the notice itself (N24). */
async function nobodyWasTold(ctx: Ctx, notice: Notice, now: Date): Promise<void> {
  if (notice.alertType === "feeChanging") await ctx.events.publish([feeChangeNoticeOutcome(notice.need("billingNoticeId"), "notDelivered", now, now)]);
}
