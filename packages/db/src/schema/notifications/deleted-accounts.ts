import { index, primaryKey, text } from "drizzle-orm/pg-core";
import { notifications, ts } from "./common.js";

/** So a late event brings nothing back. Nothing but the IDs, for 90 days (N27). */
export const deletedAccounts = notifications.table(
  "deleted_accounts",
  { accountId: text("account_id").notNull(), brandId: text("brand_id").notNull(), deletedAt: ts("deleted_at").notNull() },
  (t) => [primaryKey({ columns: [t.accountId, t.brandId] }), index("deleted_accounts_at_idx").on(t.deletedAt)],
);
