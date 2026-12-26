import type { UserId } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { identityEvent, type RevocationReason } from "../contract/events.js";
import type { DeviceKey } from "./device-key.js";

export interface LinkedDeviceState {
  id: string;
  childId: UserId;
  brandId: string;
  installationId: string;
  publicKey: DeviceKey;
  label: string;
  platform: "android" | "web";
  linkedAt: Date;
  linkedBy: UserId;
  lastSeenAt: Date | null;
  revokedAt: Date | null;
  revokedBy: string | null;
  revocationReason: RevocationReason | null;
}

/** A child's sign-in method, bound to one device and brand. Active → Revoked; revocation is final. */
export class LinkedDevice extends AggregateRoot<LinkedDeviceState> {
  static link(input: Omit<LinkedDeviceState, "linkedAt" | "lastSeenAt" | "revokedAt" | "revokedBy" | "revocationReason">, now: Date): LinkedDevice {
    const label = input.label.trim().slice(0, 80);
    invariant(label.length > 0, "error.device.label_missing");
    const device = new LinkedDevice({ ...input, label, linkedAt: now, lastSeenAt: now, revokedAt: null, revokedBy: null, revocationReason: null }, 0);
    device.raise(identityEvent("DeviceLinked", now, { deviceId: input.id, childId: input.childId, brandId: input.brandId, linkedBy: input.linkedBy }));
    return device;
  }
  static restore(state: LinkedDeviceState, revision: number): LinkedDevice {
    return new LinkedDevice(state, revision);
  }

  get childId() {
    return this.state.childId;
  }
  get brandId() {
    return this.state.brandId;
  }
  get publicKey() {
    return this.state.publicKey;
  }
  get isActive() {
    return this.state.revokedAt === null;
  }

  isSameDevice(installationId: string, publicKey: DeviceKey): boolean {
    return this.state.installationId === installationId && this.state.publicKey === publicKey;
  }

  seen(now: Date): void {
    this.state.lastSeenAt = now;
  }

  /** Repeating it changes nothing: the first reason stands. */
  revoke(reason: RevocationReason, by: string, now: Date): void {
    if (!this.isActive) return;
    this.state.revokedAt = now;
    this.state.revokedBy = by;
    this.state.revocationReason = reason;
    this.raise(identityEvent("DeviceRevoked", now, { deviceId: this.id, childId: this.state.childId, brandId: this.state.brandId, reason }));
  }
}
