import { sql } from "drizzle-orm";
import { boolean, index, integer, text, unique } from "drizzle-orm/pg-core";
import { notifications, ts } from "./common.js";
import { notices } from "./notices.js";

/** One attempt to reach one address, and the queue entry for it. */
export const deliveries = notifications.table(
  "deliveries",
  {
    id: text("id").primaryKey(),
    noticeId: text("notice_id")
      .notNull()
      .references(() => notices.id, { onDelete: "cascade" }),
    alertType: text("alert_type").notNull(),
    /** user | heldDelivery | invitation, and its ID. */
    recipientKind: text("recipient_kind").notNull(),
    recipientRef: text("recipient_ref").notNull(),
    channel: text("channel").notNull(),
    pushRegistrationId: text("push_registration_id"),
    lane: text("lane").notNull(),
    rank: integer("rank").notNull(),
    state: text("state").notNull(),
    attempts: integer("attempts").notNull(),
    readFailures: integer("read_failures").notNull(),
    nextAttemptAt: ts("next_attempt_at").notNull(),
    retryWindowStart: ts("retry_window_start").notNull(),
    staleAt: ts("stale_at").notNull(),
    leaseUntil: ts("lease_until"),
    leaseToken: text("lease_token"),
    dropReason: text("drop_reason"),
    failureReason: text("failure_reason"),
    sentAt: ts("sent_at"),
    // Two separate facts, each with its attempt.
    acceptedAt: ts("accepted_at"),
    acceptedAttempt: integer("accepted_attempt"),
    notDeliveredAt: ts("not_delivered_at"),
    notDeliveredAttempt: integer("not_delivered_attempt"),
    notDeliveredReason: text("not_delivered_reason"),
    maybeSent: boolean("maybe_sent").notNull(),
    addressFinishedAt: ts("address_finished_at"),
    proofFor: text("proof_for"),
    proofReported: text("proof_reported"),
    createdAt: ts("created_at").notNull(),
    revision: integer("revision").notNull(),
  },
  (t) => [
    unique("deliveries_address_uq").on(t.noticeId, t.recipientKind, t.recipientRef, t.channel, t.pushRegistrationId).nullsNotDistinct(),
    index("deliveries_due_idx").on(t.lane, t.rank, t.nextAttemptAt).where(sql`state = 'pending'`),
    index("deliveries_lease_idx").on(t.leaseUntil).where(sql`lease_until is not null`),
    index("deliveries_unconfirmed_idx").on(t.nextAttemptAt).where(sql`state = 'unconfirmed'`),
    index("deliveries_address_open_idx").on(t.alertType).where(sql`address_finished_at is null and state in ('sent', 'failed', 'dropped')`),
    index("deliveries_recipient_idx").on(t.recipientRef),
  ],
);
