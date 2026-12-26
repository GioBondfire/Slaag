import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { IdentitySettings } from "../../../domain/identity-settings.js";
import type { Deps } from "../../deps.js";

export interface PurgeResult {
  linkCodes: number;
  challenges: number;
  emailDeliveries: number;
  signIns: number;
  usageCounters: number;
}

/** Hourly: deletes what has run out. Nothing here is still accepted anywhere; this only tidies. */
export const purgeExpiredSecrets =
  (deps: Deps) =>
  async (input: { actor: Actor }): Promise<PurgeResult> => {
    requireSystem(input.actor);
    const now = deps.clock.now();
    const own = await deps.uow.run(async ({ repos }) => ({
      linkCodes: await repos.identity.linkCodes.deleteExpiredBefore(new Date(now.getTime() - IdentitySettings.linkCodeRetention)),
      challenges: await repos.identity.challenges.deleteExpiredBefore(now),
      emailDeliveries: await repos.identity.emailDeliveries.deleteExpiredBefore(now),
    }));
    return { ...own, signIns: await deps.signInProvider.purgeExpired(now), usageCounters: await deps.usageLimits.purgeExpired() };
  };
