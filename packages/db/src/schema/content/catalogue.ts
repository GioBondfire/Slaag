import { boolean, index, integer, jsonb, text } from "drizzle-orm/pg-core";
import { content, ts } from "./common.js";

/**
 * The live catalogue projection: stored liveness and ready-made snapshots, written in the same
 * transaction as the change; rebuildable from the tables above. Prep reads only these.
 */
export const catalogueFacts = content.table("catalogue_facts", {
  factId: text("fact_id").primaryKey(),
  live: boolean("live").notNull(),
  language: text("language").notNull(),
  subject: text("subject").notNull(),
  mergedFrom: text("merged_from").array().notNull(),
  splitFrom: text("split_from"),
  mergedInto: text("merged_into"),
  splitInto: text("split_into").array().notNull(),
  links: jsonb("links").notNull(),
  approvedAt: ts("approved_at"),
});

export const catalogueAnchors = content.table("catalogue_anchors", {
  anchorId: text("anchor_id").primaryKey(),
  factId: text("fact_id").notNull(),
  sourceDocumentId: text("source_document_id").notNull(),
  live: boolean("live").notNull(),
  editionLabel: text("edition_label"),
  pageNumbers: integer("page_numbers").array().notNull(),
  indexNodeId: text("index_node_id"),
  positionType: text("position_type").notNull(),
  tier: text("tier").notNull(),
  weight: integer("weight").notNull(),
}, (t) => [index("catalogue_anchors_scope_idx").on(t.sourceDocumentId, t.live, t.indexNodeId)]);

export const catalogueQuestions = content.table("catalogue_questions", {
  questionId: text("question_id").primaryKey(),
  sourceDocumentId: text("source_document_id").notNull(),
  live: boolean("live").notNull(),
  factIds: text("fact_ids").array().notNull(),
  anchorIds: text("anchor_ids").array().notNull(),
  snapshot: jsonb("snapshot"),
}, (t) => [index("catalogue_questions_facts_idx").using("gin", t.factIds), index("catalogue_questions_source_idx").on(t.sourceDocumentId, t.live)]);
