import { index, text } from "drizzle-orm/pg-core";
import { notifications, ts } from "./common.js";

/** Addresses the email provider reported, as keyed hashes. Removed 12 months after the last report (N21). */
export const blockedAddresses = notifications.table(
  "blocked_addresses",
  { addressHash: text("address_hash").primaryKey(), reason: text("reason").notNull(), since: ts("since").notNull(), lastReportedAt: ts("last_reported_at").notNull() },
  (t) => [index("blocked_addresses_reported_idx").on(t.lastReportedAt)],
);
