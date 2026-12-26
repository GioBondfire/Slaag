import { index, text } from "drizzle-orm/pg-core";
import { identity, ts } from "./common.js";

/** Who changed whose staff permissions, and when (I61). */
export const staffPermissionChanges = identity.table(
  "staff_permission_changes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    changedBy: text("changed_by").notNull(),
    before: text("before").array().notNull(),
    after: text("after").array().notNull(),
    reason: text("reason").notNull(),
    changedAt: ts("changed_at").notNull(),
  },
  (t) => [index("staff_permission_changes_user_idx").on(t.userId)],
);
