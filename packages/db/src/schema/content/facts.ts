import { boolean, index, integer, jsonb, primaryKey, text } from "drizzle-orm/pg-core";
import { content, oneOpenDraft, region, retirement, revision, ts, versionMeta } from "./common.js";
import { pageVersions, sourceDocuments } from "./sources.js";

/** A fact: stable ID, language, subject, lineage. Its core is versioned in fact_core_versions. */
export const facts = content.table("facts", {
  id: text("id").primaryKey(),
  language: text("language").notNull(),
  subject: text("subject").notNull(),
  mergedFrom: text("merged_from").array().notNull(),
  splitFrom: text("split_from"),
  mergedInto: text("merged_into"),
  splitInto: text("split_into").array().notNull(),
  createdAt: ts("created_at").notNull(),
  ...retirement(),
  revision: revision(),
});

export const factCoreVersions = content.table("fact_core_versions", {
  factId: text("fact_id").notNull().references(() => facts.id),
  ...versionMeta(),
  canonicalStatement: text("canonical_statement").notNull(),
  paraphrases: text("paraphrases").array().notNull(),
  factType: text("fact_type").notNull(),
  keyTerms: text("key_terms").array().notNull(),
}, (t) => [primaryKey({ columns: [t.factId, t.number] }), oneOpenDraft("fact_core_versions_open_draft_uq", t.factId, t.state)]);

/** A source anchor: stable ID; its content (region, importance, placement…) is versioned. */
export const anchors = content.table("anchors", {
  id: text("id").primaryKey(),
  factId: text("fact_id").notNull().references(() => facts.id),
  sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id),
  ...retirement(),
  revision: revision(),
}, (t) => [index("anchors_fact_idx").on(t.factId), index("anchors_source_idx").on(t.sourceDocumentId)]);

export const anchorVersions = content.table("anchor_versions", {
  anchorId: text("anchor_id").notNull().references(() => anchors.id),
  ...versionMeta(),
  pageVersionIds: text("page_version_ids").array().notNull(),
  pageNumbers: integer("page_numbers").array().notNull(),
  editionLabel: text("edition_label"),
  section: text("section"),
  regionPageVersionId: text("region_page_version_id").notNull(),
  ...region(),
  continuesOnPageVersionId: text("continues_on_page_version_id"),
  continuesOn: jsonb("continues_on"),
  verbatim: text("verbatim").notNull(),
  indexNodeId: text("index_node_id"),
  standardIds: text("standard_ids").array().notNull(),
  standardNodeIds: text("standard_node_ids").array().notNull(),
  standardOverride: boolean("standard_override").notNull(),
  positionType: text("position_type").notNull(),
  importanceTier: text("importance_tier").notNull(),
  importanceWeight: integer("importance_weight").notNull(),
  importanceSignal: text("importance_signal"),
}, (t) => [
  primaryKey({ columns: [t.anchorId, t.number] }),
  oneOpenDraft("anchor_versions_open_draft_uq", t.anchorId, t.state),
  index("anchor_versions_page_versions_idx").using("gin", t.pageVersionIds),
  index("anchor_versions_standard_nodes_idx").using("gin", t.standardNodeIds),
]);

/** One link set per fact (ID = fact ID); its links are versioned, one row per link. */
export const linkSets = content.table("link_sets", {
  factId: text("fact_id").primaryKey().references(() => facts.id),
  ...retirement(),
  revision: revision(),
});

export const linkSetVersions = content.table("link_set_versions", {
  factId: text("fact_id").notNull().references(() => linkSets.factId),
  ...versionMeta(),
}, (t) => [primaryKey({ columns: [t.factId, t.number] }), oneOpenDraft("link_set_versions_open_draft_uq", t.factId, t.state)]);

export const factLinks = content.table("fact_links", {
  factId: text("fact_id").notNull(),
  version: integer("version").notNull(),
  ord: integer("ord").notNull(),
  type: text("type").notNull(),
  targetFactId: text("target_fact_id").notNull().references(() => facts.id),
  position: integer("position"),
}, (t) => [primaryKey({ columns: [t.factId, t.version, t.ord] }), index("fact_links_target_idx").on(t.targetFactId)]);

/** A diagram/table/photo cropped from a page; its open alternative is versioned. */
export const exhibits = content.table("exhibits", {
  id: text("id").primaryKey(),
  sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id),
  pageVersionId: text("page_version_id").notNull().references(() => pageVersions.id),
  ...region(),
  type: text("type").notNull(),
  caption: text("caption").notNull(),
  mediaRef: text("media_ref").notNull(),
  linkedFactIds: text("linked_fact_ids").array().notNull(),
  ...retirement(),
  revision: revision(),
}, (t) => [index("exhibits_page_version_idx").on(t.pageVersionId), index("exhibits_facts_idx").using("gin", t.linkedFactIds)]);

export const exhibitAlternativeVersions = content.table("exhibit_alternative_versions", {
  exhibitId: text("exhibit_id").notNull().references(() => exhibits.id),
  ...versionMeta(),
  mediaRef: text("media_ref").notNull(),
  description: text("description").notNull(),
}, (t) => [primaryKey({ columns: [t.exhibitId, t.number] }), oneOpenDraft("exhibit_alternative_versions_open_draft_uq", t.exhibitId, t.state)]);
