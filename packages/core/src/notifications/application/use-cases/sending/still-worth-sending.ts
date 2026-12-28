import type { Delivery } from "../../../domain/deliveries/delivery.js";
import type { DropReason } from "../../../domain/deliveries/drop-reason.js";
import { mayEmail } from "../../../domain/email-addresses/feedback-rule.js";
import type { Notice } from "../../../domain/notices/notice.js";
import type { PushRegistration } from "../../../domain/push/push-registration.js";
import { emailOf, hasSubscriptionAccess, recipientsOf, stillInAudience } from "../../audience-reads.js";
import { CONTENT_LOADERS } from "../../content/index.js";
import type { LoadContent, Loaded } from "../../content/content-loader.js";
import type { Deps } from "../../deps.js";

type Ready = Extract<Loaded, { send: true }>;
export type Verdict =
  | { kind: "send"; loaded: Ready; to: { channel: "email"; address: string } | { channel: "push"; registration: PushRegistration } }
  | { kind: "drop"; reason: DropReason }
  | { kind: "later"; at: Date }
  /** A billing email whose owner changed: to `newOwner`, if any (N33). */
  | { kind: "ownerChanged"; newOwner: string | null };

const drop = (reason: DropReason): Verdict => ({ kind: "drop", reason });

/**
 * Asked just before every send, in this order; the first "no" is the reason on record (§4.4). A
 * context that can't answer makes it throw: the delivery then waits, and is never sent on a guess.
 */
export async function stillWorthSending(deps: Deps, notice: Notice, delivery: Delivery): Promise<Verdict> {
  const { definition, alertType, brandId } = notice;
  const { recipient, channel } = delivery;
  if (notice.isStale(deps.clock.now())) return drop("stale");
  if (await deps.switches.isOff({ lane: delivery.lane, alertType })) return drop("switchedOff");
  if (!(await stillInAudience(deps, notice, recipient))) {
    if (definition.audience.kind !== "owner") return drop("recipientGone");
    return { kind: "ownerChanged", newOwner: (await recipientsOf(deps, notice))[0]?.ref ?? null };
  }
  if (!(await hasSubscriptionAccess(deps, notice))) return drop("noAccess");

  if (definition.mutable && brandId !== null) {
    const mutes = await deps.uow.run(({ repos }) => repos.notifications.mutes.ofUsers([recipient.ref], brandId));
    if (mutes.some((m) => m.alertType === alertType && m.channel === channel)) return drop("muted");
  }

  const load = CONTENT_LOADERS[alertType] as unknown as LoadContent<typeof alertType>;
  const content = async (to: (loaded: Ready) => Promise<Verdict>): Promise<Verdict> => {
    const loaded = (await load(deps, notice)) as Loaded;
    if (loaded.send === "later") return { kind: "later", at: loaded.at };
    return loaded.send ? to(loaded) : drop(loaded.reason ?? "noLongerTrue");
  };

  if (channel === "push") {
    const registration = await liveRegistration(deps, delivery);
    return registration ? content(async (loaded) => ({ kind: "send", loaded, to: { channel, registration } })) : drop("recipientGone");
  }

  const usable = async (address: string): Promise<Verdict | null> => {
    const hash = deps.addressHasher.hash(address);
    const found = await deps.uow.run(({ repos }) => repos.notifications.blockedAddresses.find(hash));
    return mayEmail(found, definition.class) ? null : drop("blockedAddress");
  };
  if (recipient.kind === "user") {
    const address = await emailOf(deps, recipient.ref);
    if (address === null) return drop("noAddress");
    return (await usable(address)) ?? content(async (loaded) => ({ kind: "send", loaded, to: { channel, address } }));
  }
  // The address comes with the content.
  return content(async (loaded) => {
    const address = loaded.held?.recipient;
    if (address === undefined) return drop("noAddress");
    return (await usable(address)) ?? { kind: "send", loaded, to: { channel, address } };
  });
}

/** A phone whose sign-in or link has ended hears nothing more (N13). */
async function liveRegistration(deps: Deps, delivery: Delivery): Promise<PushRegistration | null> {
  const id = delivery.pushRegistrationId;
  if (id === null) return null;
  const registration = await deps.uow.run(({ repos }) => repos.notifications.registrations.find(id));
  if (!registration?.allowed || registration.userId !== delivery.recipient.ref) return null;
  if (await deps.identity.isPushHolderLive({ kind: registration.viaKind, id: registration.viaId })) return registration;
  await deps.uow.run(({ repos }) => repos.notifications.registrations.removeById(id));
  return null;
}
