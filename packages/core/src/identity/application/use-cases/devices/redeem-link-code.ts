import { networkOf } from "../../../domain/sign-in/network-address.js";
import { parseDeviceKey } from "../../../domain/devices/device-key.js";
import { parseLinkCode } from "../../../domain/devices/link-code.js";
import { LinkedDevice } from "../../../domain/devices/linked-device.js";
import { childAccessClaims } from "../../../domain/tokens/access-token-policy.js";
import { requireMethodAllowed } from "../../../domain/users/child-sign-in-policy.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import type { UserId } from "../../../../shared/kernel/actor.js";
import { commit, type Deps } from "../../deps.js";
import type { IdentityRepositories } from "../../ports/repositories.js";

export interface RedeemLinkCodeInput {
  code: string;
  /** Brand of the request; a code works only in its own (I27). */
  brandId: string;
  installationId: string;
  /** The caller's network address, as the edge established it (I66). */
  ipAddress: string;
  deviceKey: string;
  label: string;
  platform: "android" | "web";
}

export type RedeemLinkCodeResult =
  | { outcome: "linked"; linkId: string; childId: UserId; accessToken: string; accessTokenExpiresAt: Date }
  /** This device already redeemed this code: it signs in the normal way, with its key (I58). */
  | { outcome: "alreadyLinked"; linkId: string; childId: UserId }
  /** Unknown, used, expired, superseded, cancelled or another brand's: never says which (AC-A12). */
  | { outcome: "codeNotValid" }
  /** Too many wrong codes, or the counters can't be reached: nothing was looked up. */
  | { outcome: "tryAgain" };

/** A child's device or browser, not signed in yet: becomes a sign-in method of the code's child. */
export const redeemLinkCode =
  (deps: Deps) =>
  async (input: RedeemLinkCodeInput): Promise<RedeemLinkCodeResult> => {
    const publicKey = parseDeviceKey(input.deviceKey);
    invariant(deps.deviceKeys.isUsable(publicKey), "error.device.key_invalid");
    invariant(input.installationId.length >= 16 && input.installationId.length <= 100, "error.device.installation_id_invalid");

    // Committed before the lookup, so an error or crash from here on still counts as a failure (I66).
    const slot = await deps.usageLimits
      .reserve(
        [
          { type: "ip", id: deps.hasher.hash("ip", networkOf(input.ipAddress)) },
          { type: "installation", id: deps.hasher.hash("installation", input.installationId) },
        ],
        "linkCode.failedRedemption",
        deps.ids.next("attempt"),
      )
      .catch(() => ({ allowed: false }) as const);
    if (!slot.allowed) return { outcome: "tryAgain" };

    const typed = parseLinkCode(input.code);
    if (typed === null) return { outcome: "codeNotValid" };
    const codeHash = deps.hasher.hash("linkCode", typed);

    const issuerStanding = await liveCodeOfCurrentParent(deps, codeHash, input.brandId, slot.reservation);

    const result = await deps.uow.run(async (ctx) => {
      const { users, linkCodes, devices, usage } = ctx.repos.identity;
      const found = await linkCodes.findByHash(codeHash);
      if (!found) return null;
      const child = await users.lock(found.childId);
      const code = await linkCodes.findByHash(codeHash); // again, now that nobody else can change it
      if (!child || !code || code.childId !== child.id || !child.canBeLinked) return null;
      const now = deps.clock.now();

      if (code.mayRetry(input.brandId, now)) {
        const device = await devices.lock(code.redeemedLinkId as string);
        if (!device?.isActive || !device.isSameDevice(input.installationId, publicKey)) return null;
        await usage.refund(slot.reservation);
        return { outcome: "alreadyLinked" as const, linkId: device.id, childId: child.id };
      }
      if (!code.isLive(input.brandId, now) || code.id !== issuerStanding) return null;

      requireMethodAllowed(child, "linkedDevice");
      const device = LinkedDevice.link(
        {
          id: deps.ids.next("link"),
          childId: child.id,
          brandId: input.brandId,
          installationId: input.installationId,
          publicKey,
          label: input.label,
          platform: input.platform,
          linkedBy: code.issuedBy,
        },
        now,
      );
      code.redeem(device.id, input.brandId, now);
      // Two aggregates, one transaction (I37).
      await commit(ctx, linkCodes, code);
      await commit(ctx, devices, device);
      await usage.refund(slot.reservation);
      return { outcome: "linked" as const, linkId: device.id, childId: child.id };
    });

    if (result === null) return { outcome: "codeNotValid" };
    if (result.outcome === "alreadyLinked") return result;
    const access = childAccessClaims({ childId: result.childId, brandId: input.brandId, via: { method: "linkedDevice", deviceId: result.linkId } }, deps.clock.now());
    return { ...result, accessToken: await deps.tokens.sign(access), accessTokenExpiresAt: access.expiresAt };
  };

/**
 * The ID of the live code, if whoever issued it is still a parent of the account. Cancelling on
 * ParentRemoved can miss a code issued at that very moment, so this decides (I54). Links already made
 * don't depend on it (I46). Asked outside the redemption's transaction, which must not hold one
 * connection while waiting for another: a removal just after it counts as after the redemption.
 */
async function liveCodeOfCurrentParent(deps: Deps, codeHash: string, brandId: string, reservation: Parameters<IdentityRepositories["usage"]["refund"]>[0]): Promise<string | null> {
  const code = await deps.uow.run(({ repos }) => repos.identity.linkCodes.findByHash(codeHash));
  if (!code?.isLive(brandId, deps.clock.now())) return null;
  try {
    return code.isIssuerStillParent(await deps.account.parentSince(code.issuedBy, code.accountId)) ? code.id : null;
  } catch (err) {
    // The code is right and Account is down: trying again must not add up to a block (I66).
    await deps.uow.run(({ repos }) => repos.identity.usage.refund(reservation));
    throw err;
  }
}
