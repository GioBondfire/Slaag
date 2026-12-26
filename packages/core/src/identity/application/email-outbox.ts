import type { UserId } from "../../shared/kernel/actor.js";
import { identityEvent, type IdentityEventType } from "../domain/contract/events.js";
import { IdentitySettings } from "../domain/identity-settings.js";
import type { Ctx, Deps } from "./deps.js";
import type { EmailKind } from "./ports/repositories.js";

const EVENT = {
  verifyEmail: "EmailVerificationRequested",
  existingSignIn: "ExistingSignInNoticeRequested",
  googleSignIn: "GoogleSignInNoticeRequested",
  resetPassword: "PasswordResetRequested",
  staffInvitation: "StaffInvited",
  staffInvitationExisting: "StaffInvitedExisting",
} as const satisfies Partial<Record<EmailKind, IdentityEventType>>;

const LIFETIME: Record<EmailKind, number> = {
  verifyEmail: IdentitySettings.verificationLinkLifetime,
  existingSignIn: IdentitySettings.noticeLifetime,
  googleSignIn: IdentitySettings.noticeLifetime,
  resetPassword: IdentitySettings.resetLinkLifetime,
  staffInvitation: IdentitySettings.setPasswordLinkLifetime,
  staffInvitationExisting: IdentitySettings.setPasswordLinkLifetime,
  accountDeleted: IdentitySettings.finalDeliveryLifetime,
};

export interface OutgoingEmail {
  /** A fixed ID makes storing it safe to repeat. */
  id?: string;
  kind: EmailKind;
  userId: UserId;
  recipient: string;
  link: string | null;
  brandId: string | null;
  language: string;
}

/** Stores one email for Notifications to collect, encrypted, in the caller's transaction. */
export async function storeEmail(deps: Deps, ctx: Ctx, email: OutgoingEmail): Promise<string> {
  const now = deps.clock.now();
  const id = email.id ?? deps.ids.next("delivery");
  await ctx.repos.identity.emailDeliveries.add({
    id,
    kind: email.kind,
    userId: email.userId,
    recipientSealed: deps.sealer.seal(email.recipient, `${id}:recipient`),
    linkSealed: email.link === null ? null : deps.sealer.seal(email.link, `${id}:link`),
    brandId: email.brandId,
    language: email.language,
    createdAt: now,
    expiresAt: new Date(now.getTime() + LIFETIME[email.kind]),
  });
  return id;
}

/** Stores it, replaces an unsent one of the same kind, and announces it by ID only. */
export async function queueEmail(deps: Deps, ctx: Ctx, email: OutgoingEmail & { kind: keyof typeof EVENT }): Promise<string> {
  await ctx.repos.identity.emailDeliveries.deleteForUser(email.userId, [email.kind]);
  const deliveryId = await storeEmail(deps, ctx, email);
  await ctx.events.publish([
    identityEvent(EVENT[email.kind], deps.clock.now(), { deliveryId, userId: email.userId, brandId: email.brandId, language: email.language }),
  ]);
  return deliveryId;
}
