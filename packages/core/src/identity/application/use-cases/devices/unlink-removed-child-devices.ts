import { type Actor, requireSystem, type UserId } from "../../../../shared/kernel/actor.js";
import { commit, type Deps } from "../../deps.js";

/** On Account's ChildRemoved: no code or link of the child survives, and none can be made (I58). */
export const unlinkRemovedChildDevices =
  (deps: Deps) =>
  async (input: { actor: Actor; childId: string }): Promise<void> => {
    requireSystem(input.actor);
    await deps.uow.run(async (ctx) => {
      const { users, linkCodes, devices } = ctx.repos.identity;
      const child = await users.lock(input.childId as UserId);
      if (!child) return;
      const now = deps.clock.now();
      child.markRemovedFromAccount(now);
      await commit(ctx, users, child);
      for (const code of await linkCodes.openForChild(child.id)) {
        code.cancel(now);
        await commit(ctx, linkCodes, code);
      }
      for (const { id } of await devices.ofChild(child.id)) {
        const device = await devices.lock(id);
        if (!device?.isActive) continue;
        device.revoke("childRemovedFromAccount", "system", now);
        await commit(ctx, devices, device);
      }
    });
  };
