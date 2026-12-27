import { sql } from "drizzle-orm";
import { date, index, integer, text } from "drizzle-orm/pg-core";
import { notifications, ts } from "./common.js";

/** What there is to tell: one row per alert type and cause, planned once. */
export const notices = notifications.table(
  "notices",
  {
    id: text("id").primaryKey(),
    alertType: text("alert_type").notNull(),
    /** Event ID + type; for billing the notice ID + type; for the digest week, account and brand. */
    sourceKey: text("source_key").notNull().unique(),
    /** Null: staff, or the brand travels with the address. */
    brandId: text("brand_id"),
    /** Null: staff, sign-in and deletion emails. */
    accountId: text("account_id"),
    language: text("language"),

    // What it is about: IDs only.
    childId: text("child_id"),
    sessionId: text("session_id"),
    sessionRevision: integer("session_revision"),
    assessmentId: text("assessment_id"),
    portionId: text("portion_id"),
    heldDeliveryId: text("held_delivery_id"),
    invitationId: text("invitation_id"),
    billingNoticeId: text("billing_notice_id"),
    deletionId: text("deletion_id"),
    questionId: text("question_id"),
    sourceDocumentId: text("source_document_id"),
    limitSubjectType: text("limit_subject_type"),
    limitSubjectId: text("limit_subject_id"),
    limitKey: text("limit_key"),
    budgetPercent: integer("budget_percent"),
    digestWeekEndsAt: ts("digest_week_ends_at"),
    amountCents: integer("amount_cents"),
    effectiveOn: date("effective_on", { mode: "string" }),

    occurredAt: ts("occurred_at").notNull(),
    dueAt: ts("due_at").notNull(),
    /** Payment problems only. */
    deadline: ts("deadline"),
    staleAt: ts("stale_at").notNull(),
    state: text("state").notNull(),
    dropReason: text("drop_reason"),
    planAt: ts("plan_at").notNull(),
    planAttempts: integer("plan_attempts").notNull(),
    createdAt: ts("created_at").notNull(),
    revision: integer("revision").notNull(),
  },
  (t) => [
    index("notices_to_plan_idx").on(t.planAt).where(sql`state = 'waiting'`),
    index("notices_account_idx").on(t.accountId, t.brandId, t.createdAt),
    index("notices_type_idx").on(t.alertType, t.createdAt),
    index("notices_held_delivery_idx").on(t.heldDeliveryId).where(sql`held_delivery_id is not null`),
    index("notices_child_idx").on(t.childId).where(sql`child_id is not null`),
    index("notices_due_idx").on(t.dueAt),
  ],
);
