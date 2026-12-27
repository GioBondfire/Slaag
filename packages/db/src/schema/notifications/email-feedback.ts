import { sql } from "drizzle-orm";
import { index, integer, text } from "drizzle-orm/pg-core";
import { notifications, ts } from "./common.js";

/** Inbox of the email provider's reports: only the fields we need, never the original (N21). */
export const emailFeedback = notifications.table(
  "email_feedback",
  {
    /** The report's own ID, so a repeat is recognised and a later bounce isn't hidden. */
    reportId: text("report_id").primaryKey(),
    /** No foreign key: a report may outlive an erased delivery. */
    deliveryId: text("delivery_id").notNull(),
    attempt: integer("attempt"),
    kind: text("kind").notNull(),
    reason: text("reason"),
    occurredAt: ts("occurred_at").notNull(),
    /** Only for a permanent bounce or a complaint. */
    addressHash: text("address_hash"),
    receivedAt: ts("received_at").notNull().defaultNow(),
    processedAt: ts("processed_at"),
  },
  (t) => [index("email_feedback_open_idx").on(t.receivedAt).where(sql`processed_at is null`), index("email_feedback_delivery_idx").on(t.deliveryId), index("email_feedback_received_idx").on(t.receivedAt)],
);
