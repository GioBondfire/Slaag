import { sql } from "drizzle-orm";
import { foreignKey, index, integer, jsonb, primaryKey, text, uniqueIndex } from "drizzle-orm/pg-core";
import { actor, boolean, content, revision, ts } from "./common.js";

export const series = content.table("series", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  logoRef: text("logo_ref"),
  notes: text("notes").notNull().default(""),
  revision: revision(),
}, (t) => [uniqueIndex("series_name_uq").on(t.name)]);

export const sourceDocuments = content.table("source_documents", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  seriesId: text("series_id").references(() => series.id),
  edition: text("edition"),
  isbn: text("isbn"),
  grade: integer("grade"),
  subject: text("subject").notNull(),
  language: text("language").notNull(),
  coverRef: text("cover_ref"),
  openness: text("openness").notNull(),
  standardId: text("standard_id"),
  hasContent: boolean("has_content").notNull().default(false),
  tocFileId: text("toc_file_id"),
  tocRevision: text("toc_revision"),
  revision: revision(),
}, (t) => [index("source_documents_series_idx").on(t.seriesId)]);

export const brandContentLicences = content.table("brand_content_licences", {
  brandId: text("brand_id").notNull(),
  sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id),
  active: boolean("active").notNull(),
  changedBy: actor("changed_by").notNull(),
  changedAt: ts("changed_at").notNull(),
  revision: revision(),
}, (t) => [primaryKey({ columns: [t.brandId, t.sourceDocumentId] })]);

/** One per source document; nodes live in index_nodes. */
export const indexTrees = content.table("index_trees", {
  sourceDocumentId: text("source_document_id").primaryKey().references(() => sourceDocuments.id),
  status: text("status").notNull(),
  treeRevision: integer("tree_revision").notNull(),
  /** The AI's proposal (AI record): nodes, provenance, time. */
  proposal: jsonb("proposal"),
  revision: revision(),
});

export const indexNodes = content.table("index_nodes", {
  id: text("id").primaryKey(),
  sourceDocumentId: text("source_document_id").notNull().references(() => indexTrees.sourceDocumentId),
  parentId: text("parent_id"),
  level: text("level").notNull(),
  title: text("title").notNull(),
  pageFrom: integer("page_from"),
  pageTo: integer("page_to"),
  order: integer("order").notNull(),
  standardIds: text("standard_ids").array().notNull(),
  standardNodeIds: text("standard_node_ids").array().notNull(),
}, (t) => [index("index_nodes_source_idx").on(t.sourceDocumentId), foreignKey({ columns: [t.parentId], foreignColumns: [t.id] })]);

export const indexTreeHistory = content.table("index_tree_history", {
  sourceDocumentId: text("source_document_id").notNull().references(() => indexTrees.sourceDocumentId),
  treeRevision: integer("tree_revision").notNull(),
  kind: text("kind").notNull(),
  by: actor("by").notNull(),
  at: ts("at").notNull(),
}, (t) => [primaryKey({ columns: [t.sourceDocumentId, t.treeRevision, t.kind] })]);

export const uploads = content.table("uploads", {
  id: text("id").primaryKey(),
  sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id),
  sourceFileId: text("source_file_id").notNull(),
  /** SHA-256 of the file's bytes, hex (R25). */
  checksum: text("checksum").notNull(),
  grade: integer("grade"),
  section: text("section"),
  pageRangeFrom: integer("page_range_from").array().notNull(),
  pageRangeTo: integer("page_range_to").array().notNull(),
  editionLabel: text("edition_label"),
  uploadedBy: actor("uploaded_by").notNull(),
  uploadedAt: ts("uploaded_at").notNull(),
  urgency: text("urgency").notNull(),
  pageVersionIds: text("page_version_ids").array().notNull(),
  rendered: boolean("rendered").notNull(),
  /** Failed render attempts, and the last failure while the upload waits for a retry. */
  renderAttempts: integer("render_attempts").notNull().default(0),
  renderFailureReason: text("render_failure_reason"),
  renderFailureRetryable: boolean("render_failure_retryable"),
  renderFailureAt: ts("render_failure_at"),
  /** When the automatic render retry is due (the worker's minute sweep picks it up). */
  renderRetryAt: ts("render_retry_at"),
  revision: revision(),
}, (t) => [
  uniqueIndex("uploads_file_checksum_uq").on(t.sourceFileId, t.checksum),
  index("uploads_render_retry_due_idx").on(t.renderRetryAt).where(sql`not rendered and render_retry_at is not null`),
]);

export const pages = content.table("pages", {
  id: text("id").primaryKey(),
  sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id),
  editionLabel: text("edition_label"),
  pageNumber: integer("page_number").notNull(),
  versionIds: text("version_ids").array().notNull(),
  currentVersionId: text("current_version_id"),
  revision: revision(),
}, (t) => [
  // No-race row 21 (R17): one page per (source, edition, printed page); its current version is a
  // single column on that row, so two uploads of one page can't both become current.
  uniqueIndex("pages_printed_page_uq").on(t.sourceDocumentId, sql`coalesce(${t.editionLabel}, '')`, t.pageNumber),
]);

export const pageVersions = content.table("page_versions", {
  id: text("id").primaryKey(),
  sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id),
  uploadId: text("upload_id").notNull().references(() => uploads.id),
  editionLabel: text("edition_label"),
  fileIndex: integer("file_index").notNull(),
  spreadHalf: text("spread_half"),
  imageRef: text("image_ref"),
  printedPageNumber: integer("printed_page_number"),
  pageId: text("page_id").references(() => pages.id),
  state: text("state").notNull(),
  failureStep: text("failure_step"),
  failureReason: text("failure_reason"),
  failureKind: text("failure_kind"),
  failureProviderMessage: text("failure_provider_message"),
  failureAt: ts("failure_at"),
  /** When the failed step's automatic retry is due (the worker's minute sweep picks it up). */
  failureRetryAt: ts("failure_retry_at"),
  attempts: jsonb("attempts").notNull(),
  /** AI records: transcript with layout blocks, quality verdict, provenance per step. */
  transcription: jsonb("transcription"),
  quality: jsonb("quality"),
  provenance: jsonb("provenance").notNull(),
  placementStatus: text("placement_status").notNull(),
  placementNodeIds: text("placement_node_ids").array().notNull(),
  candidateIds: text("candidate_ids").array().notNull(),
  createdAt: ts("created_at").notNull(),
  revision: revision(),
}, (t) => [
  index("page_versions_source_idx").on(t.sourceDocumentId, t.state),
  index("page_versions_upload_idx").on(t.uploadId),
  index("page_versions_number_idx").on(t.sourceDocumentId, t.editionLabel, t.printedPageNumber),
  index("page_versions_retry_due_idx").on(t.failureRetryAt).where(sql`state = 'failed' and failure_retry_at is not null`),
]);

export const sourcePipelines = content.table("source_pipelines", {
  sourceDocumentId: text("source_document_id").primaryKey().references(() => sourceDocuments.id),
  consecutiveFailures: integer("consecutive_failures").notNull(),
  pausedAt: ts("paused_at"),
  pausedFailures: integer("paused_failures"),
  revision: revision(),
});
