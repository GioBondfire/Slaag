import { index, text } from "drizzle-orm/pg-core";
import { identity, ts } from "./common.js";

/** Emails waiting to be sent. Recipient and link are encrypted; events carry only the ID. */
export const pendingEmailDeliveries = identity.table(
  "pending_email_deliveries",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    userId: text("user_id").notNull(),
    recipientSealed: text("recipient_sealed").notNull(),
    linkSealed: text("link_sealed"),
    /** Null for the back office. */
    brandId: text("brand_id"),
    language: text("language").notNull(),
    createdAt: ts("created_at").notNull(),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("pending_email_deliveries_user_idx").on(t.userId, t.kind), index("pending_email_deliveries_expires_idx").on(t.expiresAt)],
);
