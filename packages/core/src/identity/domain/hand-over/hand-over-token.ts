import type { UserId } from "../../../shared/kernel/actor.js";
import { IdentitySettings } from "../identity-settings.js";
import type { HandOverIssue } from "./hand-over-ref.js";

/** Child mode, carried by the client; the server stores nothing about it (AC-A11, I41). */
export interface HandOverClaims extends HandOverIssue {
  purpose: "handOver";
  brandId: string;
  accountId: string;
  /** Every Child member of the account when it was issued. */
  children: readonly UserId[];
  app: "web" | "android";
  /** Web: 30 days, sliding on each renewal. Android: none (I55). */
  expiresAt: Date | null;
}

export function issueHandOver(input: Omit<HandOverClaims, "purpose" | "expiresAt" | "issuedAt">, now: Date): HandOverClaims {
  return { ...input, purpose: "handOver", issuedAt: now, expiresAt: expiry(input.app, now) };
}

/** Re-signed on every renewal: same children, issuer and issue time, later expiry (I44, I55). */
export function renewHandOver(claims: HandOverClaims, now: Date): HandOverClaims {
  return { ...claims, expiresAt: expiry(claims.app, now) };
}

const expiry = (app: "web" | "android", now: Date) => (app === "web" ? new Date(now.getTime() + IdentitySettings.webHandOverLifetime) : null);
