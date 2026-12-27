import { type Actor, requireParent } from "../../../../shared/kernel/actor.js";
import type { AlertType, Channel } from "../../../domain/contract/alert-types.js";
import { requireMutable } from "../../../domain/preferences/notification-preferences.js";
import type { Deps } from "../../deps.js";

/** A parent switches one alert on or off on one channel, for themselves in this brand (N9). */
export const setMute =
  (deps: Deps) =>
  async (input: { actor: Actor; alertType: AlertType; channel: Channel; muted: boolean }): Promise<void> => {
    const { actor, alertType, channel, muted } = input;
    requireParent(actor);
    requireMutable(alertType, channel);
    const mute = { userId: actor.userId, brandId: actor.brandId, alertType, channel };
    await deps.uow.run(({ repos }) => (muted ? repos.notifications.mutes.add(mute) : repos.notifications.mutes.remove(mute)));
  };
