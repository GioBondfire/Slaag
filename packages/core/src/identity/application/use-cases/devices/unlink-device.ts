import { type Actor, requireAdministrator, requireParent } from "../../../../shared/kernel/actor.js";
import { NotFound } from "../../../../shared/kernel/errors.js";
import { commit, type Deps } from "../../deps.js";

/**
 * A parent of the child, or support: the device gets no new token and starts no new session; what it
 * holds runs out within 30 minutes (I20). Unlinking twice changes nothing.
 */
export const unlinkDevice =
  (deps: Deps) =>
  async (input: { actor: Actor; linkId: string }): Promise<void> => {
    const { actor } = input;
    if (actor.kind === "staff") requireAdministrator(actor);
    else requireParent(actor);
    await deps.uow.run(async (ctx) => {
      const { devices } = ctx.repos.identity;
      const device = await devices.lock(input.linkId);
      // Another family's link looks exactly like one that doesn't exist.
      if (!device || (actor.kind === "parent" && (device.brandId !== actor.brandId || !actor.children.includes(device.childId)))) throw new NotFound("LinkedDevice", input.linkId);
      device.revoke(actor.kind === "parent" ? "removedByParent" : "removedBySupport", actor.userId, deps.clock.now());
      await commit(ctx, devices, device);
    });
  };
