import type { UserId } from "../../../../shared/kernel/actor.js";
import { handOverRef } from "../../../domain/hand-over/hand-over-ref.js";
import { renewHandOver } from "../../../domain/hand-over/hand-over-token.js";
import { isHandOverLive } from "../../../domain/hand-over/hand-over-validity.js";
import { childAccessClaims } from "../../../domain/tokens/access-token-policy.js";
import type { Deps } from "../../deps.js";
import { handOverFacts } from "../../hand-over-facts.js";

export type RenewHandOverResult =
  | { outcome: "renewed" | "suspended"; accessToken: string; accessTokenExpiresAt: Date; handOverToken: string; handOverExpiresAt: Date | null }
  | { outcome: "notLinked" };

/**
 * The app in child mode: when a child picks their name, and in the background while they use it.
 * Works from the hand-over token alone, as the access token has usually expired. While the account is
 * suspended the child gets a token that is good only for syncing earlier answers (I57).
 */
export const renewHandOverAccess =
  (deps: Deps) =>
  async (input: { handOverToken: string; childId: string; brandId: string; app: "web" | "android" }): Promise<RenewHandOverResult> => {
    const verified = await deps.tokens.verify(input.handOverToken, { purpose: "handOver", brandId: input.brandId });
    if (!verified.valid) return { outcome: "notLinked" };
    const { claims } = verified;
    const childId = input.childId as UserId;
    if (claims.app !== input.app || !claims.children.includes(childId)) return { outcome: "notLinked" };

    const facts = await handOverFacts(deps, claims, { childId, accountId: claims.accountId, brandId: claims.brandId });
    if (!isHandOverLive(claims, facts)) return { outcome: "notLinked" };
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
