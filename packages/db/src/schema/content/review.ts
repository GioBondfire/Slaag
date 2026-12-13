import { sql } from "drizzle-orm";
import { index, integer, primaryKey, text, boolean, uniqueIndex } from "drizzle-orm/pg-core";
import { jsonb } from "drizzle-orm/pg-core";
import { actor, content, revision, ts } from "./common.js";
import { questions } from "./questions.js";

export const generationRuns = content.table("generation_runs", {
  id: text("id").primaryKey(),
  startedBy: actor("started_by").notNull(),
  startedAt: ts("started_at").notNull(),
  mode: text("mode").notNull(),
  urgency: text("urgency").notNull(),
  /** The run log: selection, options, units and counts per source (read whole). */
  selection: jsonb("selection").notNull(),
  options: jsonb("options").notNull(),
  units: jsonb("units").notNull(),
  recordedUnitKeys: text("recorded_unit_keys").array().notNull(),
  perSource: jsonb("per_source").notNull(),
  costMicroUsd: integer("cost_micro_usd").notNull(),
  routes: text("routes").array().notNull(),
  status: text("status").notNull(),
  completedAt: ts("completed_at"),
  revision: revision(),
}, (t) => [index("generation_runs_completed_idx").on(t.completedAt)]);

export const reviewBatches = content.table("review_batches", {
  id: text("id").primaryKey(),
  generationRunId: text("generation_run_id").notNull().references(() => generationRuns.id),
  sourceDocumentId: text("source_document_id").notNull(),
  status: text("status").notNull(),
  openedAt: ts("opened_at").notNull(),
  closedAt: ts("closed_at"),
  revision: revision(),
});

export const reviewBatchQuestions = content.table("review_batch_questions", {
  batchId: text("batch_id").notNull().references(() => reviewBatches.id),
  questionId: text("question_id").notNull().references(() => questions.id),
  ord: integer("ord").notNull(),
  sampled: boolean("sampled").notNull(),
  verdict: text("verdict"),
}, (t) => [primaryKey({ columns: [t.batchId, t.questionId] })]);

export const reviewerModes = content.table("reviewer_modes", {
  id: text("id").primaryKey(),
  scopeKind: text("scope_kind").notNull(),
  scopeValue: text("scope_value").notNull(),
  mode: text("mode").notNull(),
  setBy: actor("set_by").notNull(),
  setAt: ts("set_at").notNull(),
  revision: revision(),
});

export const spotChecks = content.table("spot_checks", {
  id: text("id").primaryKey(),
  itemKind: text("item_kind").notNull(),
  itemId: text("item_id").notNull(),
  version: integer("version").notNull(),
  sourceDocumentId: text("source_document_id").notNull(),
  drawnAt: ts("drawn_at").notNull(),
  verdict: text("verdict"),
  checkedBy: actor("checked_by"),
  checkedAt: ts("checked_at"),
  errorType: text("error_type"),
  revision: revision(),
}, (t) => [index("spot_checks_item_idx").on(t.itemKind, t.itemId, t.version)]);

export const spotCheckTallies = content.table("spot_check_tallies", {
  sourceDocumentId: text("source_document_id").notNull(),
  itemKind: text("item_kind").notNull(),
  lifetimePassed: integer("lifetime_passed").notNull(),
  lifetimeFailed: integer("lifetime_failed").notNull(),
  /** The last 50 verdicts since auto-approval was last resumed, newest last (R13). */
  recent: jsonb("recent").notNull().default([]),
  lastHealthyAt: ts("last_healthy_at"),
  pausedBy: text("paused_by"),
  pausedAt: ts("paused_at"),
  revision: revision(),
}, (t) => [primaryKey({ columns: [t.sourceDocumentId, t.itemKind] })]);

export const problemReports = content.table("problem_reports", {
  id: text("id").primaryKey(),
  questionId: text("question_id").notNull().references(() => questions.id),
  questionVersion: integer("question_version").notNull(),
  reporterBrand: text("reporter_brand").notNull(),
  reporterAccountId: text("reporter_account_id").notNull(),
  reporterChildId: text("reporter_child_id"),
  reporterRole: text("reporter_role").notNull(),
  servedIn: text("served_in").notNull(),
  clientReportId: text("client_report_id").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull(),
  reportedAt: ts("reported_at").notNull(),
  resolvedBy: actor("resolved_by"),
  resolvedAt: ts("resolved_at"),
  outcome: text("outcome"),
  revision: revision(),
}, (t) => [
  index("problem_reports_open_idx").on(t.questionId, t.status),
  // R17: a retried report (same client ID) is stored once; one open report per account per version.
  uniqueIndex("problem_reports_client_id_uq").on(t.reporterAccountId, t.clientReportId),
  uniqueIndex("problem_reports_open_per_account_uq").on(t.questionId, t.questionVersion, t.reporterAccountId).where(sql`${t.status} = 'open'`),
]);
