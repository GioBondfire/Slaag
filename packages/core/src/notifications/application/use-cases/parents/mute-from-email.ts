import type { UserId } from "../../../../shared/kernel/actor.js";
import { requireMutable } from "../../../domain/preferences/notification-preferences.js";
import type { Deps } from "../../deps.js";

/**
 * From the digest's unsubscribe link or a mail program's one-click button (N32). Repeating is harmless.
 * A link never expires, so it can outlive its User: then it answers the same and stores nothing (N27).
 */
export const muteFromEmail =
  (deps: Deps) =>
  async (token: string): Promise<"muted" | "invalid"> => {
    const claim = deps.unsubscribeTokens.verify(token);
    if (!claim) return "invalid";
    requireMutable(claim.alertType, "email");
    const { userId, brandId } = claim;
    const marks = await deps.uow.run(({ repos }) => repos.notifications.departures.marksOf(userId, brandId));
    // The other contexts are asked outside a transaction. A removal after the marks were read leaves a
    // new one; a removal before them was committed there first, so these answers already know of it.
    if (!(await deps.account.isParentInBrand(userId, brandId))) return "muted";
    if ((await deps.identity.getUnprovenEmailAddress(userId as UserId)) === null) return "muted";
    await deps.uow.run(async ({ repos }) => {
      const { departures, mutes } = repos.notifications;
      await departures.lock(userId);
      if ((await departures.marksOf(userId, brandId)).some((mark) => !marks.includes(mark))) return;
      await mutes.add({ ...claim, channel: "email" });
    });
    return "muted";
  };
