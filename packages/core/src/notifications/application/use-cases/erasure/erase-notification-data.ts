import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";
import type { Deps } from "../../deps.js";

/**
 * An account is deleted in one brand (N27). The marker comes first, under the same lock as recording
 * and planning, so a late event creates nothing. Settings go only for members who leave the brand.
 */
export const eraseNotificationData =
  (deps: Deps) =>
  async (input: { actor: Actor; accountId: string; brandId: string; membersLeavingBrand: readonly string[] }): Promise<void> => {
    const { actor, accountId, brandId, membersLeavingBrand } = input;
    requireSystem(actor);
    await deps.uow.run(async ({ repos }) => {
      const { deletedAccounts, departures, erase, mutes, registrations } = repos.notifications;
      await deletedAccounts.lock(accountId, brandId);
      await deletedAccounts.mark(accountId, brandId, deps.clock.now());
      await inSequence([...membersLeavingBrand].sort(), async (userId) => {
        await departures.lock(userId);
        await departures.mark(userId, brandId, deps.ids.next("dep"), deps.clock.now());
        await mutes.removeUser(userId, brandId);
        await registrations.removeUser(userId, brandId);
      });
      await erase.account(accountId, brandId);
    });
  };
