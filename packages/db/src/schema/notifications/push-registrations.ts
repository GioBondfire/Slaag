import { boolean, index, text, unique } from "drizzle-orm/pg-core";
import { notifications, ts } from "./common.js";

/** Which phone reaches which User, through one sign-in or linked device (N13, N14). */
export const pushRegistrations = notifications.table(
  "push_registrations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    brandId: text("brand_id").notNull(),
    installationId: text("installation_id").notNull(),
    /** Shared by the rows of an installation in one brand; one that missed a renewal keeps the old one (N33). */
    token: text("token").notNull(),
    /** signIn | linkedDevice, and its ID. */
    viaKind: text("via_kind").notNull(),
    viaId: text("via_id").notNull(),
    allowed: boolean("notifications_allowed").notNull(),
    refreshedAt: ts("refreshed_at").notNull(),
  },
  (t) => [
    unique("push_registrations_installation_uq").on(t.installationId, t.userId, t.brandId),
    index("push_registrations_user_idx").on(t.userId, t.brandId),
    index("push_registrations_token_idx").on(t.token),
    index("push_registrations_via_idx").on(t.viaId),
  ],
);
