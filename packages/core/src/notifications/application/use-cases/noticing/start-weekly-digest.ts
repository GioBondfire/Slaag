import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { NotificationSettings } from "../../../domain/notification-settings.js";
import { lastDigestWeek } from "../../../domain/notices/digest-week.js";
import type { NoticeSeed } from "../../../domain/notices/notice.js";
import { sourceKey } from "../../../domain/notices/source-key.js";
import { type Deps, isAvailable } from "../../deps.js";
import { storeNotices } from "./record-notice.js";

/**
 * One notice per account and brand with access, for the week that has just ended (N28). Safe to
 * repeat: a restart finds the source keys and carries on. Does nothing after Monday 12:00.
 */
export const startWeeklyDigest =
  (deps: Deps) =>
  async (input: { actor: Actor }): Promise<{ week: string; accounts: number } | null> => {
    requireSystem(input.actor);
    const now = deps.clock.now();
    const week = lastDigestWeek(now);
    if (!isAvailable(deps, "weeklyDigest") || week.staleAt <= now) return null;
    let accounts = 0;
    let after: { accountId: string; brandId: string } | null = null;
    for (;;) {
      const page: { accountId: string; brandId: string }[] = await deps.account.memberships(after, NotificationSettings.digestPageSize);
      const seeds: NoticeSeed[] = [];
      for (const { accountId, brandId } of page) {
        if (!(await deps.billing.hasSubscriptionAccess(accountId, brandId, "prep"))) continue;
        seeds.push({
          alertType: "weeklyDigest",
          sourceKey: sourceKey.digest(week.name, accountId, brandId),
          brandId,
          accountId,
          language: null,
          subject: { digestWeekEndsAt: week.to },
          occurredAt: week.to,
          dueAt: week.to,
        });
      }
      // One transaction each: a lock per account, never two at once.
      for (const seed of seeds) await deps.uow.run((ctx) => storeNotices(deps, ctx, [seed]));
      accounts += seeds.length;
      after = page.at(-1) ?? null;
      if (page.length < NotificationSettings.digestPageSize || !after) return { week: week.name, accounts };
    }
  };
