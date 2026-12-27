import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import type { Deps } from "../../deps.js";

/** A User is erased: everything still held for them, in every brand. */
export const eraseUserNotifications =
  (deps: Deps) =>
  async ({ actor, userId }: { actor: Actor; userId: string }): Promise<void> => {
    requireSystem(actor);
    await deps.uow.run(async ({ repos }) => {
      const { erase, mutes, registrations } = repos.notifications;
      await erase.user(userId);
      await mutes.removeUser(userId);
      await registrations.removeUser(userId);
    });
  };
