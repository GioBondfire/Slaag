import { type Actor, requireSystem, type UserId } from "../../../../shared/kernel/actor.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";
import { commit, type Deps } from "../../deps.js";

/** On Account's ParentRemoved: that parent's unused codes stop. Devices they linked stay (I46, I54). */
export const cancelRemovedParentCodes =
  (deps: Deps) =>
  async (input: { actor: Actor; parentId: string; accountId: string }): Promise<void> => {
    requireSystem(input.actor);
    const parentId = input.parentId as UserId;
    const open = await deps.uow.run(({ repos }) => repos.identity.linkCodes.openIssuedBy(parentId, input.accountId));
    // One child at a time, holding its lock, like every other writer of codes.
    await inSequence([...new Set(open.map((c) => c.childId))], (childId) =>
      deps.uow.run(async (ctx) => {
        const { users, linkCodes } = ctx.repos.identity;
        await users.lock(childId);
        for (const code of await linkCodes.openForChild(childId)) {
          if (code.issuedBy !== parentId || code.accountId !== input.accountId) continue;
          code.cancel(deps.clock.now());
          await commit(ctx, linkCodes, code);
        }
      }),
    );
  };
