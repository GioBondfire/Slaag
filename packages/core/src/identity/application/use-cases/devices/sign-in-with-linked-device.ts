import type { UserId } from "../../../../shared/kernel/actor.js";
import { encodeSignedPayload } from "../../../domain/devices/signed-payload.js";
import { childAccessClaims } from "../../../domain/tokens/access-token-policy.js";
import { commit, type Deps } from "../../deps.js";

export interface SignInWithLinkedDeviceInput {
  linkId: string;
  brandId: string;
  challenge: string;
  payloadVersion: number;
  /** Over the versioned payload (domain/devices/signed-payload.ts), base64url. */
  signature: string;
}

export type SignInWithLinkedDeviceResult =
  | { outcome: "signedIn"; childId: UserId; accessToken: string; accessTokenExpiresAt: Date }
  /** Unlinked, deleted, unknown or another brand's: the app clears that child's data (AC-A12). */
  | { outcome: "notLinked" }
  /** The challenge or signature didn't hold up, but the link may be fine: ask for a new challenge. */
  | { outcome: "tryAgain" };

/** A child's device, in the background: proves it holds the key and gets a new 30-minute token. */
export const signInWithLinkedDevice =
  (deps: Deps) =>
  async (input: SignInWithLinkedDeviceInput): Promise<SignInWithLinkedDeviceResult> => {
    // The challenge is used up whatever the answer, so the outcome is returned, never thrown.
    const result = await deps.uow.run(async (ctx): Promise<{ childId: UserId } | "notLinked" | "tryAgain"> => {
      const { challenges, devices } = ctx.repos.identity;
      const now = deps.clock.now();
      const fresh = await challenges.consume(deps.hasher.hash("challenge", input.challenge), input.linkId, now);
      const device = await devices.lock(input.linkId);
      if (!device?.isActive || device.brandId !== input.brandId) return "notLinked";
      if (!fresh) return "tryAgain";
      const payload = encodeSignedPayload({ version: input.payloadVersion, challenge: input.challenge, linkId: input.linkId, brand: input.brandId });
      if (payload === null || !deps.deviceKeys.verify(device.publicKey, payload, input.signature)) return "tryAgain";
      device.seen(now);
      await commit(ctx, devices, device);
      return { childId: device.childId };
    });
    if (typeof result === "string") return { outcome: result };
    const access = childAccessClaims({ childId: result.childId, brandId: input.brandId, via: { method: "linkedDevice", deviceId: input.linkId } }, deps.clock.now());
    return { outcome: "signedIn", childId: result.childId, accessToken: await deps.tokens.sign(access), accessTokenExpiresAt: access.expiresAt };
  };
