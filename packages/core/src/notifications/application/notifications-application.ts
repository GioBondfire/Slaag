import { requireSystem } from "../../shared/kernel/actor.js";
import { NotificationSettings } from "../domain/notification-settings.js";
import type { NotificationsForBackOffice } from "../public/for-back-office.js";
import type { NotificationsForDevices } from "../public/for-devices.js";
import type { NotificationsForEmailLinks } from "../public/for-email-links.js";
import type { NotificationsForParentScreens } from "../public/for-parent-screens.js";
import type { NotificationsForWorker } from "../public/for-worker.js";
import { isAvailable, type NotificationsAdapters } from "./deps.js";
import { deliveryHistory } from "./queries/delivery-history.js";
import { failedEssentials } from "./queries/failed-essentials.js";
import { getPreferences } from "./queries/get-preferences.js";
import { registerPush } from "./use-cases/devices/register-push.js";
import { removePushForDevice } from "./use-cases/devices/remove-push-for-device.js";
import { unregisterPush } from "./use-cases/devices/unregister-push.js";
import { eraseNotificationData } from "./use-cases/erasure/erase-notification-data.js";
import { eraseUserNotifications } from "./use-cases/erasure/erase-user-notifications.js";
import { purgeOldRecords } from "./use-cases/housekeeping/purge-old-records.js";
import { planDueNotices } from "./use-cases/noticing/plan-due-notices.js";
import { recordNotice } from "./use-cases/noticing/record-notice.js";
import { startWeeklyDigest } from "./use-cases/noticing/start-weekly-digest.js";
import { muteFromEmail } from "./use-cases/parents/mute-from-email.js";
import { setMute } from "./use-cases/parents/set-mute.js";
import { receiveEmailFeedback } from "./use-cases/sending/receive-email-feedback.js";
import { recordEmailFeedback } from "./use-cases/sending/record-email-feedback.js";
import { resolveUnconfirmed } from "./use-cases/sending/resolve-unconfirmed.js";
import { claimDueDeliveries, sendClaimed, sendDueDeliveries } from "./use-cases/sending/send-due-deliveries.js";
import { sendAgain } from "./use-cases/staff/send-again.js";
import { unblockAddress } from "./use-cases/staff/unblock-address.js";

export interface NotificationsApplication {
  forWorker: NotificationsForWorker;
  forEmailLinks: NotificationsForEmailLinks;
  forBackOffice: NotificationsForBackOffice;
  forParentScreens: NotificationsForParentScreens;
  forDevices: NotificationsForDevices;
}

/** Every use case and query on one set of adapters, one object per kind of caller. There is no `notify()` (N2). */
export function createNotificationsApplication(deps: NotificationsAdapters): NotificationsApplication {
  return {
    forWorker: {
      isAvailable: (type) => isAvailable(deps, type),
      recordNotice: recordNotice(deps),
      planDueNotices: planDueNotices(deps),
      startWeeklyDigest: startWeeklyDigest(deps),
      claimDueDeliveries: claimDueDeliveries(deps),
      sendClaimed: sendClaimed(deps),
      sendDueDeliveries: sendDueDeliveries(deps),
      sendingLimit: (lane) => {
        const health = (lane === "push" ? deps.pushSender : deps.emailSender).health();
        return health === "down" ? 0 : health === "halfOpen" ? 1 : NotificationSettings.laneLimits[lane];
      },
      oldestDue: async ({ actor }) => {
        requireSystem(actor);
        return deps.uow.run(({ repos }) => repos.notifications.deliveries.oldestDue(deps.clock.now()));
      },
      recordEmailFeedback: recordEmailFeedback(deps),
      resolveUnconfirmed: resolveUnconfirmed(deps),
      purgeOldRecords: purgeOldRecords(deps),
      removePushForDevice: removePushForDevice(deps),
      eraseNotificationData: eraseNotificationData(deps),
      eraseUserNotifications: eraseUserNotifications(deps),
    },
    forEmailLinks: { receiveFeedback: receiveEmailFeedback(deps), muteFromEmail: muteFromEmail(deps) },
    forBackOffice: { deliveryHistory: deliveryHistory(deps), failedEssentials: failedEssentials(deps), sendAgain: sendAgain(deps), unblockAddress: unblockAddress(deps) },
    forParentScreens: { getPreferences: getPreferences(deps), setMute: setMute(deps) },
    forDevices: { registerPush: registerPush(deps), unregisterPush: unregisterPush(deps) },
  };
}
