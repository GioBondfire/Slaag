import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import type { Lane } from "../../../domain/contract/alert-types.js";
import { webAddress } from "../../../domain/contract/opens.js";
import type { Delivery } from "../../../domain/deliveries/delivery.js";
import type { SendOutcome } from "../../../domain/deliveries/send-outcome.js";
import { NotificationSettings } from "../../../domain/notification-settings.js";
import type { Notice } from "../../../domain/notices/notice.js";
import { ReadyEmail } from "../../content/ready-email.js";
import { type Ctx, type Deps, saveDelivery } from "../../deps.js";
import type { MessageRenderer } from "../../ports/message-renderer.js";
import { errorName } from "../../ports/operations.js";
import { newDelivery } from "../noticing/plan-due-notices.js";
import { finishAddress } from "./finish-address.js";
import { settleKnownAcceptance } from "./known-acceptance.js";
import { stillWorthSending, type Verdict } from "./still-worth-sending.js";

/** A delivery one worker holds until its lease ends. */
export interface Claim {
  deliveryId: string;
  token: string;
}

/** Transaction 1: takes up to `limit` due deliveries of a lane. Five-minute alerts go first (N30). */
export const claimDueDeliveries =
  (deps: Deps) =>
  async (input: { actor: Actor; lane: Lane; limit: number }): Promise<Claim[]> => {
    requireSystem(input.actor);
    if (input.limit <= 0) return [];
    const settled: string[] = [];
    const claims = await deps.uow.run(async (ctx) => {
      const now = deps.clock.now();
      const held: Claim[] = [];
      for (const delivery of await ctx.repos.notifications.deliveries.lockDue(input.lane, now, input.limit)) {
        if (await settleKnownAcceptance(ctx, delivery, now)) {
          settled.push(delivery.id);
          continue;
        }
        const token = deps.ids.next("lease");
        delivery.claim(token, now);
        await saveDelivery(ctx, delivery);
        held.push({ deliveryId: delivery.id, token });
      }
      return held;
    });
    for (const id of settled) await finishAddress(deps, id);
    return claims;
  };

/**
 * One claimed delivery from check to outcome (NOTIFICATIONS-MODULE-STRUCTURE.md › Sending, step by
 * step). The slow work happens between short transactions. Never throws.
 */
export const sendClaimed =
  (deps: Deps) =>
  async (claim: Claim): Promise<void> => {
    try {
      await attempt(deps, claim);
    } catch (err) {
      // The lease running out decides what happens to it: back to Pending, or Unconfirmed.
      deps.log.problem("sending a delivery failed", { deliveryId: claim.deliveryId, error: errorName(err) });
    }
  };

/** Claims a batch and sends it at once. The worker's lane loops use the two parts separately. */
export const sendDueDeliveries =
  (deps: Deps) =>
  async (input: { actor: Actor; lane: Lane; limit?: number }): Promise<number> => {
    const claims = await claimDueDeliveries(deps)({ ...input, limit: input.limit ?? NotificationSettings.laneLimits[input.lane] });
    await Promise.all(claims.map(sendClaimed(deps)));
    return claims.length;
  };

type Ready = Extract<Verdict, { kind: "send" }>;

async function attempt(deps: Deps, claim: Claim): Promise<void> {
  const found = await deps.uow.run(async ({ repos }) => {
    const delivery = await repos.notifications.deliveries.find(claim.deliveryId);
    const notice = delivery && (await repos.notifications.notices.find(delivery.noticeId));
    return delivery && notice ? { delivery, notice } : null;
  });
  if (!found) return; // erased meanwhile
  const { notice, delivery } = found;

  let verdict: Verdict;
  let send: ((attempt: number) => Promise<SendOutcome>) | null = null;
  try {
    verdict = await stillWorthSending(deps, notice, delivery);
    if (verdict.kind === "send") send = await prepare(deps, notice, delivery, verdict);
  } catch (err) {
    deps.log.problem("preparing a delivery failed", { deliveryId: delivery.id, alertType: notice.alertType, error: errorName(err) });
    return whileHeld(deps, claim, (d, now) => d.readFailed(now, deps.random.next()));
  }

  if (verdict.kind === "later") {
    const { at } = verdict;
    return whileHeld(deps, claim, (d) => d.waitUntil(at));
  }
  if (verdict.kind === "drop") {
    const { reason } = verdict;
    await whileHeld(deps, claim, (d, now) => d.drop(reason, now));
    deps.metrics.notSent({ alertType: notice.alertType, channel: delivery.channel, lane: delivery.lane, reason });
    return finishAddress(deps, delivery.id);
  }
  if (verdict.kind === "ownerChanged") return followOwner(deps, claim, notice, verdict.newOwner);
  if (!send) return;

  // Transaction 2: from here on it may have been sent.
  const before = deps.steadyClock.now();
  const marked = await deps.uow.run(async (ctx) => {
    const d = await ctx.repos.notifications.deliveries.lock(claim.deliveryId);
    const now = deps.clock.now();
    if (!d?.isHeldBy(claim.token, now)) return "lost";
    if (await settleKnownAcceptance(ctx, d, now)) return "settled";
    // The reads and the rendering took time too.
    if (notice.isStale(now)) {
      d.drop("stale", now);
      await saveDelivery(ctx, d);
      return "stale";
    }
    d.markDispatching(claim.token, now);
    await saveDelivery(ctx, d);
    return d.attempts;
  });
  if (marked === "lost") return;
  if (marked === "settled") return finishAddress(deps, delivery.id);
  if (marked === "stale") {
    deps.metrics.notSent({ alertType: notice.alertType, channel: delivery.channel, lane: delivery.lane, reason: "stale" });
    return finishAddress(deps, delivery.id);
  }

  // Too little of the lease left, or stale by now: back in the queue, where the next check drops a stale one.
  if (deps.steadyClock.now() - before > NotificationSettings.lease - NotificationSettings.minimumTimeToSend || notice.isStale(deps.clock.now())) {
    return whileHeld(deps, claim, (d, now) => d.undoDispatch(now));
  }
  const outcome = await send(marked).catch((err): SendOutcome => {
    deps.log.problem("a sender threw", { deliveryId: delivery.id, error: errorName(err) });
    return { kind: "unknown" };
  });

  // Transaction 3.
  let state: Delivery | undefined;
  if (outcome.kind === "accepted") {
    // A fact, so it counts even if the claim has run out meanwhile.
    state = await deps.uow.run(async (ctx) => {
      const d = await ctx.repos.notifications.deliveries.lock(claim.deliveryId);
      const now = deps.clock.now();
      d?.recordAcceptance(now, marked, now);
      if (d) await saveDelivery(ctx, d);
      return d ?? undefined;
    });
  } else {
    await whileHeld(deps, claim, async (d, now, ctx) => {
      if (!(await settleKnownAcceptance(ctx, d, now))) d.recordOutcome(outcome, now, deps.random.next());
      state = d;
    });
  }
  if (outcome.kind === "addressGone" && verdict.to.channel === "push") {
    const { token } = verdict.to.registration;
    await deps.uow.run(({ repos }) => repos.notifications.registrations.removeByToken(token));
  }
  const about = { alertType: notice.alertType, channel: delivery.channel, lane: delivery.lane };
  if (state?.stateName === "sent") deps.metrics.accepted({ ...about, afterMs: deps.clock.now().getTime() - notice.dueAt.getTime() });
  else if (state?.stateName === "failed") deps.metrics.notSent({ ...about, reason: "failed" });
  await finishAddress(deps, delivery.id);
}

/** Changes the delivery in a short transaction of its own, only while this worker still holds it. */
async function whileHeld(deps: Deps, { deliveryId, token }: Claim, change: (d: Delivery, now: Date, ctx: Ctx) => void | Promise<void>): Promise<void> {
  await deps.uow.run(async (ctx) => {
    const d = await ctx.repos.notifications.deliveries.lock(deliveryId);
    const now = deps.clock.now();
    if (!d?.isHeldBy(token, now)) return;
    await change(d, now, ctx);
    await saveDelivery(ctx, d);
  });
}

/**
 * Billing emails follow the ownership, unless the old owner may already have one, or nobody can get it:
 * then it fails, which staff see and Billing hears of (N24, N33).
 */
async function followOwner(deps: Deps, claim: Claim, notice: Notice, newOwner: string | null): Promise<void> {
  const { accountId, brandId } = notice;
  await deps.uow.run(async (ctx) => {
    const { deletedAccounts, deliveries } = ctx.repos.notifications;
    // This touches two deliveries of the account, so not while an erasure works through them.
    if (accountId !== null && brandId !== null) await deletedAccounts.lock(accountId, brandId);
    const d = await deliveries.lock(claim.deliveryId);
    const now = deps.clock.now();
    if (!d?.isHeldBy(claim.token, now)) return;
    if (d.maybeSent) d.fail("ownerChanged", now);
    else if (newOwner === null) d.fail("noOwner", now);
    else if (await handOver(deps, ctx, notice, newOwner, now)) d.drop("recipientGone", now, { replaced: true });
    else d.fail("ownerChanged", now);
    await saveDelivery(ctx, d);
  });
}

/** Whether the owner now has a delivery of their own: a new one, or the one they had before the account changed hands. */
async function handOver(deps: Deps, ctx: Ctx, notice: Notice, owner: string, now: Date): Promise<boolean> {
  const { deliveries } = ctx.repos.notifications;
  const theirs = (await deliveries.ofNotice(notice.id)).find((x) => x.recipient.ref === owner && x.channel === "email");
  if (!theirs) return deliveries.add(newDelivery(deps, notice, { recipient: { kind: "user", ref: owner }, channel: "email", pushRegistrationId: null }, now));
  const earlier = await deliveries.lock(theirs.id);
  if (!earlier) return false;
  // They got it after all while they were the owner.
  if (await settleKnownAcceptance(ctx, earlier, now)) return true;
  if (earlier.stateName !== "dropped" || earlier.dropReason !== "recipientGone" || earlier.maybeSent) return false;
  earlier.reopen(now);
  await saveDelivery(ctx, earlier);
  return true;
}

/** Everything that can be done before the message may be sent. The result holds secrets, in memory only. */
async function prepare(deps: Deps, notice: Notice, delivery: Delivery, { loaded, to }: Ready): Promise<(attempt: number) => Promise<SendOutcome>> {
  const { alertType, accountId } = notice;
  const brandId = loaded.held ? loaded.held.brandId : notice.brandId;
  const language =
    loaded.held?.language ?? notice.language ?? (accountId !== null && brandId !== null ? await deps.account.languageOf(accountId, brandId) : NotificationSettings.staffLanguage);

  if (to.channel === "push") {
    if (brandId === null || loaded.push === null) throw new Error(`${alertType} has no push`);
    const { title, body } = deps.renderer.push(alertType as Parameters<MessageRenderer["push"]>[0], loaded.push as never, { brandId, language });
    const message = { noticeId: notice.id, brandId, token: to.registration.token, alertType, title, body, opens: loaded.opens ?? ({ screen: "home", reference: null } as const), expiresAt: notice.staleAt };
    return () => deps.pushSender.send(message);
  }

  if (loaded.email === null) throw new Error(`${alertType} has no email`);
  const origin = deps.sites.originOf(brandId);
  // Only the digest can be stopped from the email itself (N17).
  const token = notice.definition.class === "digest" && brandId !== null ? deps.unsubscribeTokens.sign({ userId: delivery.recipient.ref, brandId, alertType }) : null;
  const rendered = await deps.renderer.email(alertType as Parameters<MessageRenderer["email"]>[0], loaded.email as never, {
    brandId,
    language,
    links: {
      origin,
      opens: loaded.opens ? webAddress(origin, loaded.opens) : null,
      settings: notice.definition.mutable ? webAddress(origin, { screen: "notificationSettings", reference: null }) : null,
      unsubscribe: token === null ? null : `${origin}/unsubscribe#token=${token}`,
    },
  });
  const email = new ReadyEmail(brandId, `${delivery.recipient.kind}:${delivery.recipient.ref}`, to.address, rendered, token === null ? null : `${origin}/api/email/unsubscribe?token=${token}`);
  return (attemptNumber) => deps.emailSender.send(email, { deliveryId: delivery.id, attempt: attemptNumber, alertType });
}
