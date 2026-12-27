import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import type { Deps } from "../../deps.js";

/** A User is erased: everything still held for them, in every brand. */
export const eraseUserNotifications =
  (deps: Deps) =>
  async ({ actor, userId }: { actor: Actor; userId: string }): Promise<void> => {
    requireSystem(actor);
    await deps.uow.run(async ({ repos }) => {
      const { departures, erase, mutes, registrations } = repos.notifications;
      await departures.lock(userId);
      await departures.mark(userId, null, deps.ids.next("dep"), deps.clock.now());
      await mutes.removeUser(userId);
      await registrations.removeUser(userId);
      await erase.user(userId);
    });
  };
