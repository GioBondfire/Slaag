import { sql } from "drizzle-orm";
import { bigint, bigserial, index, integer, jsonb, pgSchema, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Cross-cutting technical tables that belong to no business context (ARCHITECTURE.md › data). */
export const system = pgSchema("system");

/** Transactional outbox: written in the same transaction as the change, relayed at least once. */
export const outbox = system.table(
  "outbox",
  {
    id: bigserial("id", { mode: "bigint" }).primaryKey(),
    /** Event ID handed to handlers (idempotency key). */
    eventId: text("event_id").notNull().unique(),
    context: text("context").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /**
     * Events with the same key are delivered in order; other keys do not wait. Set by the
     * publisher from the aggregate that raised the event (Content: `contentEventOrderKey`).
     */
    orderKey: text("order_key").notNull(),
    relayedAt: timestamp("relayed_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    /** After a failed attempt: not retried before this time (back-off). */
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    lastError: text("last_error"),
    /** Given up after too many attempts: no longer retried, and no longer holds back its key. */
    parkedAt: timestamp("parked_at", { withTimezone: true }),
  },
  (t) => [
    index("outbox_unrelayed_idx").on(t.id).where(sql`relayed_at is null and parked_at is null`),
    index("outbox_pending_by_key_idx").on(t.orderKey, t.id).where(sql`relayed_at is null and parked_at is null`),
  ],
);

/** Usage-limit counters per (subject, limit, window); conditional increment (invariant 15). */
export const usageLimits = system.table(
  "usage_limits",
  {
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    limitKey: text("limit_key").notNull(),
    window: text("window").notNull(),
    used: bigint("used", { mode: "number" }).notNull().default(0),
    limit: bigint("limit", { mode: "number" }).notNull(),
    flaggedAt: timestamp("flagged_at", { withTimezone: true }),
    /** A breach blocks the subject until then, even after the window rolls over (Identity I66). */
    blockedUntil: timestamp("blocked_until", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.subjectType, t.subjectId, t.limitKey, t.window] })],
);

/** Attempts handed back after a success, so a refund applies once (usage-limits `refund`). */
export const usageLimitRefunds = system.table("usage_limit_refunds", {
  attemptId: text("attempt_id").primaryKey(),
  refundedAt: timestamp("refunded_at", { withTimezone: true }).notNull().defaultNow(),
});
