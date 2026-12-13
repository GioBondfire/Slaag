import type { Id } from "../../../../shared/kernel/ids.js";

export type SeriesId = Id<"Series">;
export type SourceDocumentId = Id<"SourceDocument">;
export type FactId = Id<"Fact">;
export type AnchorId = Id<"Anchor">;
export type FactCandidateId = Id<"FactCandidate">;
export type QuestionId = Id<"Question">;
export type PageVersionId = Id<"PageVersion">;
export type IndexNodeId = Id<"IndexNode">;
export type StandardNodeId = Id<"StandardNode">;
export type ExhibitId = Id<"Exhibit">;

export const FACT_TYPES = [
  "definition",
  "fact",
  "list_item",
  "process_step",
  "cause_and_effect",
  "date_or_event",
  "diagram_label",
] as const;
export type FactType = (typeof FACT_TYPES)[number];

/** Where on the page an anchor sits (AC-C7). */
export const POSITION_TYPES = [
  "margin_keyword_box",
  "body",
  "heading",
  "summary_box",
  "caption",
  "example_or_enrichment",
  "activity",
] as const;
export type PositionType = (typeof POSITION_TYPES)[number];

/** The textbook signal behind a proposed importance (AC-C26). */
export const IMPORTANCE_SIGNALS = [
  "margin_keyword",
  "bold_term",
  "heading",
  "summary_box",
  "end_of_chapter_question",
  "body_text",
  "enrichment",
] as const;
export type ImportanceSignal = (typeof IMPORTANCE_SIGNALS)[number];

export const EXHIBIT_TYPES = ["diagram", "table", "chart_or_graph", "map", "photo", "illustration", "timeline", "other"] as const;
export type ExhibitType = (typeof EXHIBIT_TYPES)[number];

export type KeyTerm = string;
export type Paraphrase = string;

/** Area of a page image in relative coordinates (0–1); may continue onto the next page. */
export interface PageRegion {
  pageVersionId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  continuesOn?: { pageVersionId: string; x: number; y: number; width: number; height: number };
}

export interface IndexNodeRef {
  indexTreeId: string;
  nodeId: string;
}

export interface StandardNodeRef {
  standardId: string;
  nodeId: string;
}

/** Index nodes or page ranges within one source document (page ranges against the main edition). */
export type Scope =
  | { sourceDocumentId: string; kind: "index_nodes"; nodeIds: string[] }
  | { sourceDocumentId: string; kind: "page_ranges"; ranges: { from: number; to: number }[] };
