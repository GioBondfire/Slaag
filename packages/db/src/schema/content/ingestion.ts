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
}, (t) => [primaryKey({ columns: [t.taskKind, t.role] })]);

/** Revision row for the routing table aggregate (one row, id "default"). */
export const aiRoutingTables = content.table("ai_routing_tables", { id: text("id").primaryKey(), revision: revision() });


/**
 * AI provider jobs between submit and acknowledge, for any provider adapter (OpenRouter first).
 * The process that submits is not always the one that collects, so jobs and outcomes wait here.
 * Batch jobs keep their request body until sent, then the provider's opaque batch ID. Rows go on
 * acknowledge.
 */
export const aiProviderResults = content.table("ai_provider_results", {
  taskId: text("task_id").primaryKey(),
  provider: text("provider").notNull(),
  kind: text("kind").notNull(),
  route: jsonb("route").notNull(),
  mode: text("mode").notNull(),
  /** Request body of a job not yet sent (a batch job waiting, or a real-time job held); cleared once sent. */
  request: jsonb("request"),
  /** The provider's batch ID, or `reserved:…` while a batch submit is in progress. */
  batchId: text("batch_id"),
  batchedAt: ts("batched_at"),
  /** Null while the job is unfinished. */
  outcome: jsonb("outcome"),
  claimedAt: ts("claimed_at").notNull(),
  finishedAt: ts("finished_at"),
}, (t) => [index("ai_provider_results_provider_idx").on(t.provider, t.finishedAt), index("ai_provider_results_batch_idx").on(t.provider, t.batchId)]);

/**
 * AI providers that stopped taking work (credit ran out, key refused). While a row exists, the
 * provider's jobs are held, not sent; a person resumes it (the row goes) once credit is restored.
 */
export const aiProviderHolds = content.table("ai_provider_holds", {
  provider: text("provider").primaryKey(),
  reason: text("reason").notNull(),
  message: text("message").notNull(),
  since: ts("since").notNull(),
});
