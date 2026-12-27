import type { UserId } from "../../../../shared/kernel/actor.js";
import { handOverRef } from "../../../domain/hand-over/hand-over-ref.js";
import { renewHandOver } from "../../../domain/hand-over/hand-over-token.js";
import { isHandOverLive, isIssuerStanding } from "../../../domain/hand-over/hand-over-validity.js";
import { childAccessClaims } from "../../../domain/tokens/access-token-policy.js";
import type { Deps } from "../../deps.js";
import { handOverFacts } from "../../hand-over-facts.js";

export type RenewHandOverResult =
  | { outcome: "renewed" | "suspended"; accessToken: string; accessTokenExpiresAt: Date; handOverToken: string; handOverExpiresAt: Date | null }
  /** `handOverGoesOn`: only this child is refused; the token still serves the siblings (I55, I64). */
  | { outcome: "notLinked"; handOverGoesOn: boolean };

/**
 * The app in child mode: when a child picks their name, and in the background while they use it.
 * Works from the hand-over token alone, as the access token has usually expired. While the account is
 * suspended the child gets a token that is good only for syncing earlier answers (I57).
 */
export const renewHandOverAccess =
  (deps: Deps) =>
  async (input: { handOverToken: string; childId: string; brandId: string; app: "web" | "android" }): Promise<RenewHandOverResult> => {
    const verified = await deps.tokens.verify(input.handOverToken, { purpose: "handOver", brandId: input.brandId });
    if (!verified.valid) return { outcome: "notLinked", handOverGoesOn: false };
    const { claims } = verified;
    const childId = input.childId as UserId;
    if (claims.app !== input.app) return { outcome: "notLinked", handOverGoesOn: false };

    const facts = await handOverFacts(deps, claims, { childId, accountId: claims.accountId, brandId: claims.brandId });
    if (!isIssuerStanding(claims, facts)) return { outcome: "notLinked", handOverGoesOn: false };
    if (!claims.children.includes(childId) || !isHandOverLive(claims, facts)) return { outcome: "notLinked", handOverGoesOn: true };
    const suspended = (await deps.billing.accessOf(claims.accountId, claims.brandId)) === "suspended";

    const now = deps.clock.now();
    const access = childAccessClaims({ childId, brandId: claims.brandId, via: { method: "handOver", handOverRef: handOverRef(claims) }, syncOnly: suspended }, now);
    const renewed = renewHandOver(claims, now);
    if (renewed.expiresAt) await deps.signInProvider.keepHandedOver(claims.signInId, renewed.expiresAt);
    return {
      outcome: suspended ? "suspended" : "renewed",
      accessToken: await deps.tokens.sign(access),
      accessTokenExpiresAt: access.expiresAt,
      handOverToken: await deps.tokens.sign(renewed),
      handOverExpiresAt: renewed.expiresAt,
    };
  };
