import type { UserId } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { identityEvent } from "../contract/events.js";
import { IdentitySettings } from "../identity-settings.js";

export type LinkCodeState = "issued" | "redeemed" | "expired" | "superseded" | "cancelled";

export interface DeviceLinkCodeState {
  id: string;
  codeHash: string;
  childId: UserId;
  brandId: string;
  accountId: string;
  issuedBy: UserId;
  issuedAt: Date;
  expiresAt: Date;
  state: LinkCodeState;
  endedAt: Date | null;
  redeemedLinkId: string | null;
}

/** Issued → Redeemed | Expired | Superseded | Cancelled. Single use, one child, 15 minutes (AC-A9). */
export class DeviceLinkCode extends AggregateRoot<DeviceLinkCodeState> {
  static issue(input: Pick<DeviceLinkCodeState, "id" | "codeHash" | "childId" | "brandId" | "accountId" | "issuedBy">, now: Date): DeviceLinkCode {
    const code = new DeviceLinkCode(
      { ...input, issuedAt: now, expiresAt: new Date(now.getTime() + IdentitySettings.linkCodeLifetime), state: "issued", endedAt: null, redeemedLinkId: null },
      0,
    );
    code.raise(identityEvent("LinkCodeIssued", now, { codeId: input.id, childId: input.childId, brandId: input.brandId }));
    return code;
  }
  static restore(state: DeviceLinkCodeState, revision: number): DeviceLinkCode {
    return new DeviceLinkCode(state, revision);
  }

  get childId() {
    return this.state.childId;
  }
  get accountId() {
    return this.state.accountId;
  }
  get issuedBy() {
    return this.state.issuedBy;
  }
  get redeemedLinkId() {
    return this.state.redeemedLinkId;
  }
  get expiresAt() {
    return this.state.expiresAt;
  }

  isLive(brandId: string, now: Date): boolean {
    return this.state.state === "issued" && this.state.brandId === brandId && now < this.state.expiresAt;
  }

  /**
   * Whether its issuer has been a parent of the account, without a break, since before issuing it
   * (I54). Leaving and joining again doesn't revive a code, as with a hand-over.
   */
  isIssuerStillParent(parentOfAccountSince: Date | null): boolean {
    return parentOfAccountSince !== null && parentOfAccountSince <= this.state.issuedAt;
  }

  /** Whether a repeat of the redemption that already happened may still be answered (I58). */
  mayRetry(brandId: string, now: Date): boolean {
    return this.state.state === "redeemed" && this.state.brandId === brandId && now < this.state.expiresAt;
  }

  redeem(linkId: string, brandId: string, now: Date): void {
    invariant(this.isLive(brandId, now), "error.link_code.not_valid");
    this.state.state = "redeemed";
    this.state.endedAt = now;
    this.state.redeemedLinkId = linkId;
    this.raise(identityEvent("LinkCodeRedeemed", now, { codeId: this.id, linkId, childId: this.state.childId, brandId }));
  }

  /** A newer code for the same child takes over. */
  supersede(now: Date): void {
    this.end(now < this.state.expiresAt ? "superseded" : "expired", now);
  }

  /** The child or the issuing parent left the account, or the account was deleted. */
  cancel(now: Date): void {
    this.end(now < this.state.expiresAt ? "cancelled" : "expired", now);
  }

  private end(state: LinkCodeState, now: Date): void {
    if (this.state.state !== "issued") return;
    this.state.state = state;
    this.state.endedAt = now;
  }
}
