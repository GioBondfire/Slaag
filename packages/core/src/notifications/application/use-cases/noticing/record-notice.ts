import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";
import { EVENT_TRIGGERS, type NoticeableEvent, type NoticeableEventType } from "../../../domain/catalogue/event-triggers.js";
import { Notice, type NoticeSeed } from "../../../domain/notices/notice.js";
import { type Ctx, type Deps, isAvailable } from "../../deps.js";

/**
 * An event from another context → one waiting notice per alert type, once. Nothing else: the outbox
 * relay holds its rows meanwhile, so no rendering, no reads elsewhere and no provider here.
 */
export const recordNotice =
  (deps: Deps) =>
  async <T extends NoticeableEventType>(input: { actor: Actor; type: T; event: NoticeableEvent<T> }): Promise<void> => {
    requireSystem(input.actor);
    const seeds = EVENT_TRIGGERS[input.type].seeds(input.event).filter((s) => isAvailable(deps, s.alertType));
    if (seeds.length > 0) await deps.uow.run((ctx) => storeNotices(deps, ctx, seeds));
  };

/** Skips a deleted account's (N27) and those whose source key exists. */
export async function storeNotices(deps: Deps, ctx: Ctx, seeds: readonly NoticeSeed[]): Promise<void> {
  const { notices, deletedAccounts } = ctx.repos.notifications;
  await inSequence(seeds, async (seed) => {
    if (seed.accountId !== null && seed.brandId !== null) {
      await deletedAccounts.lock(seed.accountId, seed.brandId);
      if (await deletedAccounts.isDeleted(seed.accountId, seed.brandId)) return;
    }
    await notices.add(Notice.create(deps.ids.next("notice"), seed, deps.clock.now()));
  });
}
