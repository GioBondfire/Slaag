import { primaryKey, text } from "drizzle-orm/pg-core";
import { notifications } from "./common.js";

/** A row means muted. It belongs to the person, per brand (N9). */
export const mutedAlerts = notifications.table(
  "muted_alerts",
  { userId: text("user_id").notNull(), brandId: text("brand_id").notNull(), alertType: text("alert_type").notNull(), channel: text("channel").notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.brandId, t.alertType, t.channel] })],
);
