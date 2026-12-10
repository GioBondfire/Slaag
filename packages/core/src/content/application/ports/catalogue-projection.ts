import type { ImportanceTier } from "../../domain/facts/importance.js";
import type { FactLink } from "../../domain/facts/fact-link-set.js";
import type { PositionType } from "../../domain/facts/value-objects/index.js";
import type { LiveQuestion } from "../../public/catalogue-contract/live-question.js";

export interface CatalogueFactRow {
  factId: string;
  live: boolean;
  language: string;
  subject: string;
  mergedFrom: string[];
  splitFrom: string | null;
  mergedInto: string | null;
  splitInto: string[];
  /** Outgoing links of the live link set; link liveness (both ends live) is applied on read. */
  links: FactLink[];
  approvedAt: Date | null;
}

export interface CatalogueAnchorRow {
  anchorId: string;
  factId: string;
  sourceDocumentId: string;
  live: boolean;
  editionLabel: string | null;
  pageNumbers: number[];
  indexNodeId: string | null;
  positionType: PositionType;
  tier: ImportanceTier;
  weight: number;
}

export interface CatalogueQuestionRow {
  questionId: string;
  sourceDocumentId: string;
  live: boolean;
  factIds: string[];
  anchorIds: string[];
  /** Ready-made snapshot of the live version (null when there is no approved version). */
  snapshot: LiveQuestion | null;
}

/**
 * The live catalogue projection (write side): stored liveness plus ready-made snapshots, so Prep's
 * reads are plain indexed lookups. Rebuildable from the system of record (`clear` + recalculate).
 */
export interface CatalogueProjection {
  upsertFact(row: CatalogueFactRow): Promise<void>;
  upsertAnchor(row: CatalogueAnchorRow): Promise<void>;
  upsertQuestion(row: CatalogueQuestionRow): Promise<void>;
  findFact(factId: string): Promise<CatalogueFactRow | undefined>;
  findAnchor(anchorId: string): Promise<CatalogueAnchorRow | undefined>;
  /** Drops the rows of these sources (all rows when omitted) before a rebuild. */
  clear(sourceDocumentIds?: readonly string[]): Promise<void>;
}
