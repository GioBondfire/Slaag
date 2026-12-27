import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import type { Deps } from "../../deps.js";

/** A device was unlinked: the registration that came through it goes, a sibling's stays. */
export const removePushForDevice =
  (deps: Deps) =>
  async ({ actor, linkedDeviceId }: { actor: Actor; linkedDeviceId: string }): Promise<void> => {
    requireSystem(actor);
    await deps.uow.run(({ repos }) => repos.notifications.registrations.removeByDevice(linkedDeviceId));
  };
