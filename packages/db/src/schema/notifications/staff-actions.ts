import { index, text } from "drizzle-orm/pg-core";
import { notifications, ts } from "./common.js";

/** Who sent something again or unblocked an address, when, why and what came of it. Outlives the delivery (N34). */
export const staffActions = notifications.table(
  "staff_actions",
  {
    id: text("id").primaryKey(),
    action: text("action").notNull(),
    deliveryId: text("delivery_id"),
    userId: text("user_id"),
    staffUserId: text("staff_user_id").notNull(),
    reason: text("reason").notNull(),
    outcome: text("outcome").notNull(),
    at: ts("at").notNull(),
  },
  (t) => [index("staff_actions_delivery_idx").on(t.deliveryId), index("staff_actions_user_idx").on(t.userId), index("staff_actions_at_idx").on(t.at)],
);
