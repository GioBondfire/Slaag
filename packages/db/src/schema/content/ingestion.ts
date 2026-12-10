import { bigint, doublePrecision, index, integer, jsonb, primaryKey, text } from "drizzle-orm/pg-core";
import { actor, content, revision, ts } from "./common.js";
import { pageVersions, sourceDocuments } from "./sources.js";

/**
 * Extraction output awaiting Gate 1 (an AI record): core as columns (shown in queues), the proposed
 * anchor, links, reconciliation proposal and edit history as JSONB.
 */
export const factCandidates = content.table("fact_candidates", {
  id: text("id").primaryKey(),
  sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id),
  pageVersionId: text("page_version_id").notNull().references(() => pageVersions.id),
  language: text("language").notNull(),
  subject: text("subject").notNull(),
  canonicalStatement: text("canonical_statement").notNull(),
  paraphrases: text("paraphrases").array().notNull(),
  factType: text("fact_type").notNull(),
  keyTerms: text("key_terms").array().notNull(),
  anchor: jsonb("anchor").notNull(),
  links: jsonb("links").notNull(),
  proposal: jsonb("proposal"),
  review: text("review").notNull(),
  doubts: text("doubts").array().notNull(),
  status: text("status").notNull(),
  resolution: jsonb("resolution"),
  history: jsonb("history").notNull(),
  revision: revision(),
}, (t) => [index("fact_candidates_page_version_idx").on(t.pageVersionId), index("fact_candidates_queue_idx").on(t.status, t.review)]);

/** Every AI task: input, outcome, route and cost (AI record; provenance and out-of-order results). */
export const aiTasks = content.table("ai_tasks", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  subject: jsonb("subject").notNull(),
  attempt: integer("attempt").notNull(),
  input: jsonb("input"),
  context: jsonb("context"),
  urgency: text("urgency").notNull(),
  provider: text("provider"),
  model: text("model"),
  promptVersion: text("prompt_version"),
  routeRole: text("route_role").notNull(),
  championTaskId: text("champion_task_id"),
  status: text("status").notNull(),
  output: jsonb("output"),
  failure: jsonb("failure"),
  costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull(),
  submittedAt: ts("submitted_at").notNull(),
  collectedAt: ts("collected_at"),
  revision: revision(),
}, (t) => [index("ai_tasks_status_idx").on(t.status), index("ai_tasks_champion_idx").on(t.championTaskId)]);

/** The AI routing table: champion and shadow route per task kind. */
export const aiRoutes = content.table("ai_routes", {
  taskKind: text("task_kind").notNull(),
  role: text("role").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(),
  sampleRate: doublePrecision("sample_rate"),
  setBy: actor("set_by").notNull(),
  setAt: ts("set_at").notNull(),
  evalRunId: text("eval_run_id"),
}, (t) => [primaryKey({ columns: [t.taskKind, t.role] })]);

/** Revision row for the routing table aggregate (one row, id "default"). */
export const aiRoutingTables = content.table("ai_routing_tables", { id: text("id").primaryKey(), revision: revision() });

/** Content AI evaluation runs (scores per task kind and route); written by the eval tooling. */
export const evalRuns = content.table("eval_runs", {
  id: text("id").primaryKey(),
  taskKind: text("task_kind").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(),
  passed: text("passed").notNull(),
  scores: jsonb("scores").notNull(),
  ranAt: ts("ran_at").notNull(),
});
