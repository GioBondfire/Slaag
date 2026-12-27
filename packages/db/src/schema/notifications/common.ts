import { pgSchema, timestamp } from "drizzle-orm/pg-core";

/**
 * Notifications' schema (docs/logical-design/NOTIFICATIONS-MODULE-STRUCTURE.md). It has no column for
 * an email address, a name, a link or a message text, and must never get one (N5, N12).
 */
export const notifications = pgSchema("notifications");

export const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
