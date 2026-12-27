/**
 * @slaag/core/notifications/server: for the apps' composition roots only, enforced by the dependency
 * rules. Build it last: it reads the other contexts, and none of them calls it.
 */
export { createNotificationsAdapters } from "./adapters/create-notifications-adapters.js";
export { type NotificationsSecrets, readNotificationsSecrets, readSendingSettings, type SendingSettings } from "./adapters/notifications-secrets.js";
export { type NotificationsSenders, notificationsSenders, type Sender } from "./adapters/notifications-senders.js";
export { createNotificationsApplication, type NotificationsApplication } from "./application/notifications-application.js";
export type { NotificationsAdapters } from "./application/deps.js";
