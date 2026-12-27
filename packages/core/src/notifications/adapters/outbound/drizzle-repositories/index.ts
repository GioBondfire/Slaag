import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { NotificationsRepositories } from "../../../application/ports/repositories.js";
import { deliveryRepository } from "./deliveries.js";
import { feedbackRepository } from "./feedback.js";
import { noticeRepository, omissionRepository } from "./notices.js";
import { recordRepositories } from "./records.js";
import { settingsRepositories } from "./settings.js";

/** Notifications' repositories on one transaction. */
export const notificationsRepositories = (tx: Db): NotificationsRepositories => ({
  notices: noticeRepository(tx),
  omissions: omissionRepository(tx),
  deliveries: deliveryRepository(tx),
  feedback: feedbackRepository(tx),
  ...settingsRepositories(tx),
  ...recordRepositories(tx),
});
