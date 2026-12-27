import { type Actor, requireParent } from "../../../shared/kernel/actor.js";
import { ALERT_CATALOGUE } from "../../domain/catalogue/alert-catalogue.js";
import { MUTABLE_ALERT_TYPES } from "../../domain/catalogue/channel-plan.js";
import type { NotificationPreferences } from "../../public/for-parent-screens.js";
import type { Deps } from "../deps.js";

export const getPreferences =
  (deps: Deps) =>
  async (actor: Actor): Promise<NotificationPreferences> => {
    requireParent(actor);
    const { userId, brandId } = actor;
    const address = await deps.identity.getUnprovenEmailAddress(userId);
    return deps.uow.run(async ({ repos }) => {
      const { mutes, registrations, blockedAddresses } = repos.notifications;
      const muted = await mutes.ofUsers([userId], brandId);
      const phones = await registrations.ofUsers([userId], brandId);
      return {
        alerts: MUTABLE_ALERT_TYPES.map((alertType) => ({
          alertType,
          channels: ALERT_CATALOGUE[alertType].channels.map((channel) => ({ channel, muted: muted.some((m) => m.alertType === alertType && m.channel === channel) })),
        })),
        hasPhone: phones.some((p) => p.allowed),
        emailBlocked: address !== null && (await blockedAddresses.find(deps.addressHasher.hash(address))) !== undefined,
      };
    });
  };
