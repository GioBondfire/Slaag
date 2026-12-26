import type { DomainEvent } from "../../../shared/kernel/domain-event.js";
import type { StaffPermission } from "../../../shared/kernel/actor.js";

export type RevocationReason = "removedByParent" | "removedBySupport" | "childRemovedFromAccount" | "accountDeleted";

/** Emails carry only a delivery ID: Notifications collects address and link with `takeDelivery` (I63). */
export interface EmailRequested {
  deliveryId: string;
  userId: string;
  /** Null for the back office. */
  brandId: string | null;
  language: string;
}

/** Every Identity event. No payload ever holds a secret, an email address or a name. */
export interface IdentityEventPayloads {
  /** Information only: it starts nothing (I52). */
  UserRegistered: { userId: string; brandId: string | null; app: "web" | "android" | "backOffice" };
  UserErased: { userId: string };
  DeviceLinked: { deviceId: string; childId: string; brandId: string; linkedBy: string };
  DeviceRevoked: { deviceId: string; childId: string; brandId: string; reason: RevocationReason };
  /** An account deletion removed the record; projections drop the link (I59). */
  LinkedDeviceDeleted: { linkId: string };
  /** `finalDeliveryId`: the temporary copy of the address for the deletion confirmation (I60). */
  IdentityErasureCompleted: { deletionId: string; finalDeliveryId: string | null };

  EmailVerificationRequested: EmailRequested;
  ExistingSignInNoticeRequested: EmailRequested;
  GoogleSignInNoticeRequested: EmailRequested;
  PasswordResetRequested: EmailRequested;
  StaffInvited: EmailRequested;
  StaffInvitedExisting: EmailRequested;

  // Internal: not re-exported to other contexts by name, but relayed like the rest.
  LinkCodeIssued: { codeId: string; childId: string; brandId: string };
  LinkCodeRedeemed: { codeId: string; linkId: string; childId: string; brandId: string };
  StaffPermissionsChanged: { userId: string; before: readonly StaffPermission[]; after: readonly StaffPermission[] };
}

export type IdentityEventType = keyof IdentityEventPayloads;
export type IdentityEvent<T extends IdentityEventType = IdentityEventType> = DomainEvent<T, IdentityEventPayloads[T]>;

export function identityEvent<T extends IdentityEventType>(type: T, occurredAt: Date, payload: IdentityEventPayloads[T]): IdentityEvent<T> {
  return { type, occurredAt, payload };
}

/** Outbox order: events about one device, code, deletion or User are delivered in order. */
export function identityEventOrderKey(event: DomainEvent): string {
  const p = event.payload as Partial<Record<"deviceId" | "linkId" | "deletionId" | "codeId" | "userId", string>>;
  const link = p.deviceId ?? (event.type === "LinkedDeviceDeleted" ? p.linkId : undefined);
  if (link) return `identity:link:${link}`;
  if (p.deletionId) return `identity:deletion:${p.deletionId}`;
  if (p.codeId) return `identity:code:${p.codeId}`;
  return `identity:user:${p.userId ?? event.type}`;
}
