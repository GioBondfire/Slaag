import { index, primaryKey, text } from "drizzle-orm/pg-core";
import { notifications, ts } from "./common.js";

/** A User whose settings were just removed, in one brand or in all (`*`). Kept a day: only requests under way need it (N27). */
export const departures = notifications.table(
  "departures",
  { userId: text("user_id").notNull(), brandId: text("brand_id").notNull(), mark: text("mark").notNull(), departedAt: ts("departed_at").notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.brandId] }), index("departures_at_idx").on(t.departedAt)],
);
