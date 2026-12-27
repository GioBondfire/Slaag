import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { InvariantViolation, invariant } from "../../../shared/kernel/errors.js";
import { ALERT_CATALOGUE, type AlertDefinition } from "../catalogue/alert-catalogue.js";
import type { Recipient } from "../catalogue/audience.js";
import type { AlertType, Channel, Lane } from "../contract/alert-types.js";
import { feeChangeNoticeOutcome } from "../contract/events.js";
import { NotificationSettings } from "../notification-settings.js";
import { mergeOutcome } from "./acceptance-rule.js";
import type { DropReason } from "./drop-reason.js";
import { nextAttemptAt, nextReadAt } from "./retry-policy.js";
import type { SendOutcome } from "./send-outcome.js";
import { unknownOutcomeRule } from "./unknown-outcome-rule.js";

export type DeliveryStateName = "pending" | "preparing" | "dispatching" | "sent" | "unconfirmed" | "failed" | "dropped";

export interface DeliveryState {
  id: string;
  noticeId: string;
  alertType: AlertType;
  recipientKind: Recipient["kind"];
  recipientRef: string;
  channel: Channel;
  pushRegistrationId: string | null;
  lane: Lane;
  /** Lower goes first within the lane (N30). */
  rank: number;
  state: DeliveryStateName;
  /** Sends handed to the provider. */
  attempts: number;
  /** Times in a row another context couldn't answer. */
  readFailures: number;
  /** Pending: when to try. Unconfirmed: when to stop waiting for a report. */
  nextAttemptAt: Date;
  retryWindowStart: Date;
  staleAt: Date;
  leaseUntil: Date | null;
  leaseToken: string | null;
  dropReason: DropReason | null;
  failureReason: string | null;
  sentAt: Date | null;
  /** Acceptance and non-delivery are separate facts, each with its attempt (N22). */
  acceptedAt: Date | null;
  acceptedAttempt: number | null;
  notDeliveredAt: Date | null;
  notDeliveredAttempt: number | null;
  notDeliveredReason: string | null;
  /** An earlier attempt may have gone out, and nobody knows (N25). */
  maybeSent: boolean;
  /** Identity was told it may delete the address. */
  addressFinishedAt: Date | null;
  /** Fee change emails: Billing's notice ID, and what Billing was last told (N24). */
  proofFor: string | null;
  proofReported: "accepted" | "notDelivered" | null;
  createdAt: Date;
}

export interface NewDelivery {
  id: string;
  noticeId: string;
  alertType: AlertType;
  recipient: Recipient;
  channel: Channel;
  pushRegistrationId: string | null;
  lane: Lane;
  rank: number;
  firstAttemptAt: Date;
  staleAt: Date;
  proofFor: string | null;
}

const FINAL: readonly DeliveryStateName[] = ["sent", "failed", "dropped"];

/**
 * One attempt to reach one address, and the queue entry for it (N4). Preparing means nothing was
 * sent yet; Dispatching means it may have been (N23).
 */
export class Delivery extends AggregateRoot<DeliveryState> {
  static create(input: NewDelivery, now: Date): Delivery {
    const { recipient, firstAttemptAt, ...rest } = input;
    return new Delivery(
      {
        ...rest,
        recipientKind: recipient.kind,
        recipientRef: recipient.ref,
        state: "pending",
        attempts: 0,
        readFailures: 0,
        nextAttemptAt: firstAttemptAt,
        retryWindowStart: firstAttemptAt,
        leaseUntil: null,
        leaseToken: null,
        dropReason: null,
        failureReason: null,
        sentAt: null,
        acceptedAt: null,
        acceptedAttempt: null,
        notDeliveredAt: null,
        notDeliveredAttempt: null,
        notDeliveredReason: null,
        maybeSent: false,
        addressFinishedAt: null,
        proofReported: null,
        createdAt: now,
      },
      0,
    );
  }
  static restore(state: DeliveryState, revision: number): Delivery {
    return new Delivery(state, revision);
  }

  get noticeId() {
    return this.state.noticeId;
  }
  get recipient(): Recipient {
    return { kind: this.state.recipientKind, ref: this.state.recipientRef };
  }
  get channel() {
    return this.state.channel;
  }
  get lane() {
    return this.state.lane;
  }
  get pushRegistrationId() {
    return this.state.pushRegistrationId;
  }
  get stateName() {
    return this.state.state;
  }
  get attempts() {
    return this.state.attempts;
  }
  get dropReason() {
    return this.state.dropReason;
  }
  get acceptedAt() {
    return this.state.acceptedAt;
  }
  get maybeSent() {
    return this.state.maybeSent;
  }
  get isFinal() {
    return FINAL.includes(this.state.state);
  }
  get addressIsFinished() {
    return this.state.addressFinishedAt !== null;
  }
  private get definition(): AlertDefinition {
    return ALERT_CATALOGUE[this.state.alertType];
  }

  // --- the claim

  claim(token: string, now: Date): void {
    invariant(this.state.state === "pending", "error.notification.not_claimable");
    this.state.state = "preparing";
    this.lease(token, now);
  }
  /** Whether this worker still holds the claim. */
  isHeldBy(token: string, now: Date): boolean {
    return (this.state.state === "preparing" || this.state.state === "dispatching") && this.state.leaseToken === token && this.state.leaseUntil !== null && this.state.leaseUntil > now;
  }
  /** From here on the message may have been sent. */
  markDispatching(token: string, now: Date): void {
    invariant(this.state.state === "preparing" && this.isHeldBy(token, now) && !this.state.acceptedAt, "error.notification.claim_lost");
    this.state.state = "dispatching";
    this.state.attempts++;
    this.lease(token, now);
  }
  /** Marked, but the worker ran out of time before sending: certainly not sent. */
  undoDispatch(now: Date): void {
    invariant(this.state.state === "dispatching", "error.notification.claim_lost");
    this.state.attempts--;
    this.toPending(now);
  }

  // --- what the check says

  drop(reason: DropReason, now: Date, options: { replaced?: boolean } = {}): void {
    invariant(!this.isFinal && this.state.state !== "dispatching", "error.notification.final");
    this.endLease();
    this.state.state = "dropped";
    this.state.dropReason = reason;
    if (!options.replaced) this.reportProof(now, now);
  }
  /** Its recipient holds the role again, after a successor took its place: it waits as if new (N33). */
  reopen(now: Date): void {
    invariant(this.state.state === "dropped" && this.state.dropReason === "recipientGone" && !this.state.acceptedAt && !this.state.maybeSent, "error.notification.final");
    this.state.dropReason = null;
    this.state.readFailures = 0;
    this.state.retryWindowStart = now;
    this.toPending(now);
  }
  /** A read of another context failed. */
  readFailed(now: Date, random: number): void {
    this.state.readFailures++;
    this.toPending(nextReadAt(this.state.readFailures, now, random));
  }
  /** Not its turn yet: the last deletion email waits for the first (N26). */
  waitUntil(at: Date): void {
    this.toPending(at);
  }
  /** Left to staff, without another send. */
  fail(reason: string, now: Date): void {
    this.endLease();
    this.state.state = "failed";
    this.state.failureReason = reason;
    this.reportProof(now, now);
  }

  // --- what happened

  /** The worker's own result. A report that arrived meanwhile wins. */
  recordOutcome(outcome: SendOutcome, now: Date, random: number): void {
    invariant(this.state.state === "dispatching", "error.notification.claim_lost");
    this.state.readFailures = 0;
    const merged = mergeOutcome(this.state.acceptedAt !== null, outcome);
    switch (merged.kind) {
      case "accepted":
        return this.recordAcceptance(now, this.state.attempts, now);
      case "refused":
        return this.fail(merged.reason, now);
      case "addressGone":
        return this.fail("addressGone", now);
      case "unknown":
        return this.becomeUnconfirmed(now);
      case "tryAgain":
        return this.retryOrFail(now, random, "attemptsUsedUp", merged.retryAfterMs);
    }
  }

  /** From the provider's answer or its report, in whatever state the delivery is (N22). Dropped stays dropped. */
  recordAcceptance(at: Date, attempt: number | null, now: Date): void {
    if (!this.state.acceptedAt) {
      this.state.acceptedAt = at;
      this.state.acceptedAttempt = attempt;
    }
    if (this.state.state !== "sent" && this.state.state !== "dropped") {
      this.endLease();
      this.state.state = "sent";
      this.state.sentAt = this.state.acceptedAt;
      this.state.failureReason = null;
    }
    this.reportProof(this.state.acceptedAt, now);
  }

  /** Bounced or rejected by the provider after it took the email. Keeps the first report. */
  recordNonDelivery(at: Date, reason: string, attempt: number | null, now: Date): void {
    if (this.state.notDeliveredAt) return;
    this.state.notDeliveredAt = at;
    this.state.notDeliveredReason = reason;
    this.state.notDeliveredAttempt = attempt;
    // It can only bounce if the provider took it.
    this.recordAcceptance(this.state.acceptedAt ?? at, this.state.acceptedAttempt ?? attempt, now);
  }

  /** Its worker died or was too slow (N23). */
  leaseEnded(now: Date): void {
    invariant(this.state.leaseUntil !== null && this.state.leaseUntil <= now, "error.notification.lease_not_ended");
    if (this.state.state === "preparing") return this.toPending(now);
    invariant(this.state.state === "dispatching", "error.notification.lease_not_ended");
    this.becomeUnconfirmed(now);
  }

  /** The wait for a report is over. */
  resolveUnconfirmed(now: Date, random: number): void {
    invariant(this.state.state === "unconfirmed", "error.notification.not_unconfirmed");
    if (this.state.nextAttemptAt > now) return;
    if (unknownOutcomeRule(this.definition, this.state.channel).then === "giveUp") return this.fail("unconfirmed", now);
    this.retryOrFail(now, random, "unconfirmed");
  }

  /**
   * A system administrator sends it once more (N25). Never after a known acceptance; after an unknown
   * outcome only if they confirm that the parent may get it twice.
   */
  sendAgain(now: Date, confirmedMayRepeat: boolean): void {
    if (this.state.acceptedAt) throw new InvariantViolation("error.notification.already_accepted");
    if (this.state.state !== "failed" || this.definition.class !== "essential") throw new InvariantViolation("error.notification.not_resendable");
    // Identity has deleted the address: only a new link helps, and the person asks for that.
    if (this.addressIsFinished || this.definition.finishesHeldAddress) throw new InvariantViolation("error.notification.ask_for_new_email");
    if (this.state.staleAt <= now) throw new InvariantViolation("error.notification.too_late");
    if (this.state.maybeSent && !confirmedMayRepeat) throw new InvariantViolation("error.notification.confirm_may_repeat");
    this.state.failureReason = null;
    // They accepted the risk of a second email: from here on it is a delivery like any other.
    this.state.maybeSent = false;
    this.state.retryWindowStart = now;
    this.toPending(now);
  }

  markAddressFinished(now: Date): void {
    invariant(this.isFinal, "error.notification.not_final");
    this.state.addressFinishedAt ??= now;
  }

  // --- inside

  private lease(token: string, now: Date): void {
    this.state.leaseToken = token;
    this.state.leaseUntil = new Date(now.getTime() + NotificationSettings.lease);
  }
  private endLease(): void {
    this.state.leaseToken = null;
    this.state.leaseUntil = null;
  }
  private toPending(at: Date): void {
    this.endLease();
    this.state.state = "pending";
    this.state.nextAttemptAt = at;
  }
  private becomeUnconfirmed(now: Date): void {
    this.endLease();
    this.state.state = "unconfirmed";
    this.state.maybeSent = true;
    this.state.nextAttemptAt = new Date(now.getTime() + unknownOutcomeRule(this.definition, this.state.channel).waitMs);
  }
  private retryOrFail(now: Date, random: number, reason: string, retryAfterMs?: number): void {
    const at = nextAttemptAt(this.state.channel, { attempts: this.state.attempts, windowStart: this.state.retryWindowStart, staleAt: this.state.staleAt, now, random, retryAfterMs });
    if (at) this.toPending(at);
    else this.fail(reason, now);
  }

  /** Tells Billing about a fee change email whenever the outcome changes (N24). */
  private reportProof(at: Date, now: Date): void {
    if (this.state.proofFor === null) return;
    const outcome = this.state.notDeliveredAt ? "notDelivered" : this.state.acceptedAt ? "accepted" : "notDelivered";
    if (outcome === this.state.proofReported) return;
    this.state.proofReported = outcome;
    this.raise(feeChangeNoticeOutcome(this.state.proofFor, outcome, this.state.notDeliveredAt ?? at, now));
  }
}
