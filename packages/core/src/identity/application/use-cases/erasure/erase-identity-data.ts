import { type Actor, requireSystem, type UserId } from "../../../../shared/kernel/actor.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";
import { identityEvent } from "../../../domain/contract/events.js";
import { commit, type Ctx, type Deps } from "../../deps.js";
import { storeEmail } from "../../email-outbox.js";

/** Account's AccountErasureDue: Account decided who goes; Identity erases what it is told (I29, I60). */
export interface EraseIdentityDataInput {
  /** Stable per deletion: a retry carries on where the last attempt stopped. */
  deletionId: string;
  brandId: string;
  /** Every child of the account, also those who live on in another brand. */
  children: readonly string[];
  /** Members who belong to no other account or brand. */
  usersToErase: readonly string[];
  /** Who gets the "your account is deleted" email. */
  finalDelivery: { userId: string; language: string } | null;
}

export const eraseIdentityData =
  (deps: Deps) =>
  async (input: EraseIdentityDataInput & { actor: Actor }): Promise<void> => {
    requireSystem(input.actor);
    const { deletionId, brandId } = input;
    const finalDeliveryId = `delivery_${deletionId}`;

    /** Runs a step unless an earlier attempt finished it. The mark commits with the step's own writes. */
    const step = async (name: string, work: (ctx: Ctx) => Promise<void>) =>
      deps.uow.run(async (ctx) => {
        const run = await ctx.repos.identity.erasureRuns.lock(deletionId);
        if (!run || run.finishedAt || run.stepsDone.includes(name)) return;
        await work(ctx);
        await ctx.repos.identity.erasureRuns.update({ ...run, stepsDone: [...run.stepsDone, name] });
      });

    await deps.uow.run(({ repos }) => repos.identity.erasureRuns.add({ deletionId, brandId, stepsDone: [], startedAt: deps.clock.now(), finishedAt: null }));

    // Keep the address for the last email while there still is one.
    const final = input.finalDelivery;
    if (final) {
      const address = await emailOf(deps, final.userId as UserId);
      await step("finalDelivery", async (ctx) => {
        if (address) await storeEmail(deps, ctx, { id: finalDeliveryId, kind: "accountDeleted", userId: final.userId as UserId, recipient: address, link: null, brandId, language: final.language });
      });
    }

    await inSequence(input.children, (childId) => step(`child:${childId}`, (ctx) => deleteChildLinks(deps, ctx, childId as UserId, brandId)));
    await inSequence(input.usersToErase, (userId) => eraseUser(deps, step, userId as UserId, brandId));

    await deps.uow.run(async (ctx) => {
      const { erasureRuns, emailDeliveries } = ctx.repos.identity;
      const run = await erasureRuns.lock(deletionId);
      if (!run || run.finishedAt) return;
      const now = deps.clock.now();
      const delivery = await emailDeliveries.find(finalDeliveryId);
      await erasureRuns.update({ ...run, finishedAt: now });
      await ctx.events.publish([identityEvent("IdentityErasureCompleted", now, { deletionId, finalDeliveryId: delivery ? finalDeliveryId : null })]);
    });
  };

async function emailOf(deps: Deps, userId: UserId): Promise<string | null> {
  const user = await deps.uow.run(({ repos }) => repos.identity.users.find(userId));
  return user?.signInProfileRef ? ((await deps.signInProvider.findProfile(user.signInProfileRef))?.email ?? null) : null;
}

/** The brand's codes are cancelled and its device records removed, leaving a bare marker (I39, I59). */
async function deleteChildLinks(deps: Deps, ctx: Ctx, childId: UserId, brandId: string): Promise<void> {
  const { users, linkCodes, devices } = ctx.repos.identity;
  await users.lock(childId);
  const now = deps.clock.now();
  for (const code of await linkCodes.openForChild(childId, brandId)) {
    code.cancel(now);
    await commit(ctx, linkCodes, code);
  }
  for (const { id } of await devices.ofChild(childId, brandId)) {
    const device = await devices.lock(id);
    if (!device) continue;
    device.revoke("accountDeleted", "system", now);
    await ctx.events.publish(device.pullEvents());
    await devices.delete(id, now);
    await ctx.events.publish([identityEvent("LinkedDeviceDeleted", now, { linkId: id })]);
  }
}

/**
 * Slaag's mark first, then the provider's record, then done: whatever fails in between, the person
 * can't sign in and a retry finishes the job. Staff keep their identity and lose only this brand's
 * sign-ins (I61).
 */
async function eraseUser(deps: Deps, step: (name: string, work: (ctx: Ctx) => Promise<void>) => Promise<void>, userId: UserId, brandId: string): Promise<void> {
  const user = await deps.uow.run(async (ctx) => {
    const { users, emailDeliveries } = ctx.repos.identity;
    await users.lockStaffPermissions(); // nobody becomes staff between the check and the mark
    const found = await users.lock(userId);
    if (!found || found.isStaff || found.isErased) return found;
    found.erase(deps.clock.now());
    await commit(ctx, users, found);
    await emailDeliveries.deleteForUser(userId, ["verifyEmail", "existingSignIn", "googleSignIn", "resetPassword", "staffInvitation", "staffInvitationExisting"]);
    return found;
  });
  if (!user) return;
  if (user.isStaff) {
    const ref = user.signInProfileRef;
    if (ref) await deps.signInProvider.endSignInsInBrand(ref, brandId);
    return;
  }
  if (user.signInProfileRef) await deps.signInProvider.deleteProfile(user.signInProfileRef);
  await step(`user:${userId}`, async (ctx) => {
    const { users } = ctx.repos.identity;
    const erased = await users.lock(userId);
    if (!erased) return;
    erased.completeErasure(deps.clock.now());
    await commit(ctx, users, erased);
  });
}
