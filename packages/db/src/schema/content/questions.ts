import { index, jsonb, primaryKey, text } from "drizzle-orm/pg-core";
import { content, oneOpenDraft, retirement, revision, versionMeta } from "./common.js";
import { sourceDocuments } from "./sources.js";

export const questions = content.table("questions", {
  id: text("id").primaryKey(),
  sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id),
  generationRunId: text("generation_run_id"),
  ...retirement(),
  revision: revision(),
}, (t) => [index("questions_run_idx").on(t.generationRunId)]);

/**
 * Question, model answer and rubric versioned together. The body, model answer and rubric vary by
 * type and are always read whole: JSONB with a format version (ARCHITECTURE.md › data).
 */
export const questionVersions = content.table("question_versions", {
  questionId: text("question_id").notNull().references(() => questions.id),
  ...versionMeta(),
  type: text("type").notNull(),
  difficulty: text("difficulty").notNull(),
  factIds: text("fact_ids").array().notNull(),
  anchorIds: text("anchor_ids").array().notNull(),
  exhibitId: text("exhibit_id"),
  basis: text("basis").notNull(),
  body: jsonb("body").notNull(),
  modelAnswer: jsonb("model_answer").notNull(),
  rubric: jsonb("rubric").notNull(),
}, (t) => [
  primaryKey({ columns: [t.questionId, t.number] }),
  oneOpenDraft("question_versions_open_draft_uq", t.questionId, t.state),
  index("question_versions_facts_idx").using("gin", t.factIds),
  index("question_versions_anchors_idx").using("gin", t.anchorIds),
]);
