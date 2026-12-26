import { IdentitySettings } from "../identity-settings.js";
import type { TokenPurpose } from "./token-purpose.js";

/** A signing key's place in a rotation. The keys themselves are runtime secrets (I45). */
export type SigningKeyStatus =
  /** Accepted, not used to sign yet: step one of a rotation. */
  | { state: "verifyOnly" }
  | { state: "current"; since: Date }
  /** `retiredAt`: when it stopped being current. */
  | { state: "retiring"; retiredAt: Date };

const WINDOW: Record<TokenPurpose, number> = {
  childAccess: IdentitySettings.childAccessTokenLifetime,
  handOver: IdentitySettings.webHandOverLifetime,
};

/** A retired key is accepted 30 minutes for access tokens and 30 days for hand-over tokens (I44). */
export function isKeyAccepted(key: SigningKeyStatus, purpose: TokenPurpose, now: Date): boolean {
  return key.state !== "retiring" || now.getTime() - key.retiredAt.getTime() <= WINDOW[purpose];
}

export type SigningKeyProblem = { kind: "noCurrentKey" } | { kind: "rotationDue"; keyId: string } | { kind: "removeRetiredKey"; keyId: string };

/** What the operator must act on (CheckSigningKeys). */
export function signingKeyProblems(keys: readonly { id: string; status: SigningKeyStatus }[], now: Date): SigningKeyProblem[] {
  const problems: SigningKeyProblem[] = [];
  if (!keys.some((k) => k.status.state === "current")) problems.push({ kind: "noCurrentKey" });
  for (const { id, status } of keys) {
    if (status.state === "current" && now.getTime() - status.since.getTime() > IdentitySettings.signingKeyRotationPeriod) problems.push({ kind: "rotationDue", keyId: id });
    if (status.state === "retiring" && !isKeyAccepted(status, "handOver", now)) problems.push({ kind: "removeRetiredKey", keyId: id });
  }
  return problems;
}
