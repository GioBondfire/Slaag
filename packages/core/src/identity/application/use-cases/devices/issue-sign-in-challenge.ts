import { networkOf } from "../../../domain/sign-in/network-address.js";
import { issueChallenge } from "../../../domain/devices/sign-in-challenge.js";
import { SIGNED_PAYLOAD_VERSION } from "../../../domain/devices/signed-payload.js";
import type { Deps } from "../../deps.js";

export type IssueChallengeResult = { outcome: "issued"; challenge: string; payloadVersion: number; expiresAt: Date } | { outcome: "tryAgain" };

/**
 * A child's device, in the background: something fresh to sign, for one link, once, within 2 minutes
 * (I65). An unknown link gets a challenge too: only signing in reveals whether it is linked.
 */
export const issueSignInChallenge =
  (deps: Deps) =>
  async (input: { linkId: string; ipAddress: string }): Promise<IssueChallengeResult> => {
    const slot = await deps.usageLimits
      .reserve([{ type: "ip", id: deps.hasher.hash("ip", networkOf(input.ipAddress)) }], "deviceSignIn.challenge", deps.ids.next("attempt"))
      .catch(() => ({ allowed: false }) as const);
    if (!slot.allowed) return { outcome: "tryAgain" };
    const challenge = deps.secrets.challenge();
    const stored = issueChallenge(deps.hasher.hash("challenge", challenge), input.linkId, deps.clock.now());
    await deps.uow.run(({ repos }) => repos.identity.challenges.add(stored));
    return { outcome: "issued", challenge, payloadVersion: SIGNED_PAYLOAD_VERSION, expiresAt: stored.expiresAt };
  };
