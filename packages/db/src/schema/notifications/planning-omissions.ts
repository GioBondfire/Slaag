import { bigserial, index, text } from "drizzle-orm/pg-core";
import { notifications } from "./common.js";
import { notices } from "./notices.js";

/** Whom or which channel planning left out, and why. Kept as long as the notice (N34). */
export const planningOmissions = notifications.table(
  "planning_omissions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    noticeId: text("notice_id")
      .notNull()
      .references(() => notices.id, { onDelete: "cascade" }),
    /** Null: there was nobody to tell. */
    userId: text("user_id"),
    channel: text("channel"),
    reason: text("reason").notNull(),
  },
  (t) => [index("planning_omissions_notice_idx").on(t.noticeId), index("planning_omissions_user_idx").on(t.userId)],
);
