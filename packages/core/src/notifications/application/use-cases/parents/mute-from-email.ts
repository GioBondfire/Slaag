import { requireMutable } from "../../../domain/preferences/notification-preferences.js";
import type { Deps } from "../../deps.js";

/** From the digest's unsubscribe link or a mail program's one-click button (N32). Repeating is harmless. */
export const muteFromEmail =
  (deps: Deps) =>
  async (token: string): Promise<"muted" | "invalid"> => {
    const claim = deps.unsubscribeTokens.verify(token);
    if (!claim) return "invalid";
    requireMutable(claim.alertType, "email");
    await deps.uow.run(({ repos }) => repos.notifications.mutes.add({ ...claim, channel: "email" }));
    return "muted";
  };
