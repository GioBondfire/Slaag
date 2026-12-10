import { doublePrecision, index, integer, primaryKey, text } from "drizzle-orm/pg-core";
import { content, revision } from "./common.js";
import { sourceDocuments } from "./sources.js";

export const standards = content.table("standards", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  levelNames: text("level_names").array().notNull(),
  mappingDepth: integer("mapping_depth").notNull(),
  openness: text("openness").notNull(),
  revision: revision(),
});

export const standardNodes = content.table("standard_nodes", {
  id: text("id").primaryKey(),
  standardId: text("standard_id").notNull().references(() => standards.id),
  level: integer("level").notNull(),
  parentId: text("parent_id"),
  order: integer("order").notNull(),
  teachingTimeHours: doublePrecision("teaching_time_hours"),
  assessmentWeighting: doublePrecision("assessment_weighting"),
  revision: revision(),
}, (t) => [index("standard_nodes_standard_idx").on(t.standardId)]);

/** A node's text per language (title, description, content items). */
export const standardNodeTexts = content.table("standard_node_texts", {
  nodeId: text("node_id").notNull().references(() => standardNodes.id),
  language: text("language").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  contentItems: text("content_items").array().notNull(),
}, (t) => [primaryKey({ columns: [t.nodeId, t.language] })]);

export const standardNodeCandidates = content.table("standard_node_candidates", {
  id: text("id").primaryKey(),
  standardId: text("standard_id").notNull().references(() => standards.id),
  sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id),
  language: text("language").notNull(),
  level: integer("level").notNull(),
  parentCandidateId: text("parent_candidate_id"),
  order: integer("order").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  contentItems: text("content_items").array().notNull(),
  proposedMatchNodeId: text("proposed_match_node_id"),
  status: text("status").notNull(),
  resultingNodeId: text("resulting_node_id"),
  revision: revision(),
}, (t) => [index("standard_node_candidates_source_idx").on(t.sourceDocumentId)]);
