import type { GenerationOptions } from "../../domain/questions/generation-run.js";
import type { FactSelection } from "../../domain/questions/fact-selection.js";
import type { MicroUsd } from "../../../shared/kernel/money.js";
import type { AiTaskKind } from "../../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../../domain/ai-work/provenance.js";
import type { ItemKind } from "../../domain/review/versioned-item.js";
import type { PipelineState } from "../../domain/sources/page-version.js";
import type { AnchorPreference } from "../../domain/facts/anchor-preference.js";
import type { FactLineageRef, FactRef } from "../../domain/catalogue/fact-ref.js";
import type { LiveQuestion } from "../../domain/catalogue/live-question.js";
import type { Difficulty, QuestionType } from "../../domain/questions/question-types.js";
import type { Scope } from "../../domain/facts/value-objects/index.js";

/**
 * READ side: one read port per query service, returning flat, screen-shaped rows.
 * No aggregates, no domain behaviour. Back-office lists filter by series (O17).
 */
export interface SourceFilter {
  seriesId?: string;
  sourceDocumentId?: string;
}

export interface PipelineStatusRow {
  sourceDocumentId: string;
  title: string;
  seriesId: string | null;
  paused: boolean;
  countsByState: Partial<Record<PipelineState, number>>;
  /** Failed steps waiting for a retry. A failed render has no page version yet (`pageVersionId` null). */
  failures: {
    pageVersionId: string | null;
    uploadId: string;
    step: string;
    reason: string;
    kind: string;
    /** Failed attempts of this step so far. */
    attempts: number;
    /** False only for a render of a file whose bytes changed in Drive (R25): it can never be retried. */
    retryable: boolean;
    retryAt: Date | null;
  }[];
  aiCostMicroUsd: MicroUsd;
}
export interface PipelineStatusReads {
  pipelineStatus(filter: SourceFilter): Promise<PipelineStatusRow[]>;
}

export type ReviewQueueKind = "candidates" | "fact_cores" | "anchors" | "link_sets" | "questions" | "sampled_questions" | "problem_reports" | "spot_checks";
export interface ReviewQueueRow {
  itemKind: ItemKind | "fact_candidate" | "problem_report" | "spot_check";
  itemId: string;
  version: number | null;
  sourceDocumentId: string | null;
  summary: string;
  /** Reasons the AI reviewer doubted it, if any. */
  doubts: string[];
  since: Date;
}
export interface ReviewQueueReads {
  queue(kind: ReviewQueueKind, filter: SourceFilter): Promise<ReviewQueueRow[]>;
}

export interface WorkQueueRow {
  pageVersionId: string;
  sourceDocumentId: string;
  uploadId: string;
  printedPageNumber: number | null;
  detail: string;
}
export interface WorkQueueReads {
  pageNumberQueue(filter: SourceFilter): Promise<WorkQueueRow[]>;
  unplacedQueue(filter: SourceFilter): Promise<WorkQueueRow[]>;
  rephotoQueue(filter: SourceFilter): Promise<WorkQueueRow[]>;
}

export interface CoverageRow {
  sourceDocumentId: string;
  title: string;
  seriesId: string | null;
  pagesUploaded: number;
  pagesFlagged: number;
  pagesExtracted: number;
  pagesUnplaced: number;
  factsApproved: number;
  questionsGenerated: number;
  questionsLive: number;
  /** Facts with a live anchor in this source but no live question anchored in it (AC-C31). */
  factsWithoutLiveQuestion: number;
}
export interface CoverageReads {
  coverage(filter: SourceFilter): Promise<CoverageRow[]>;
}

export interface SpotCheckRateRow {
  sourceDocumentId: string;
  itemKind: ItemKind;
  checks: number;
  failed: number;
  errorRate: number;
  autoApprovalPaused: boolean;
}
export interface SpotCheckReads {
  errorRates(filter: SourceFilter): Promise<SpotCheckRateRow[]>;
}

export interface RunLogRow {
  generationRunId: string;
  startedBy: string;
  startedAt: Date;
  completedAt: Date | null;
  mode: string;
  selection: FactSelection;
  options: GenerationOptions;
  perSource: Record<string, { created: number; droppedDuplicate: number; droppedInvalid: number; droppedModelAnswer: number }>;
  routes: string[];
  costMicroUsd: MicroUsd;
}
export interface RunLogReads {
  runs(filter: SourceFilter): Promise<RunLogRow[]>;
}

export interface ItemHistoryRow {
  itemKind: ItemKind;
  itemId: string;
  versions: { number: number; state: string; createdBy: string; createdAt: Date; approval: string | null; editImpact: string | null; feedback: string | null }[];
  transitions: { at: Date; by: string; version: number | null; from: string; to: string; reason: string | null }[];
}
export interface ItemHistoryReads {
  history(itemKind: ItemKind, itemId: string): Promise<ItemHistoryRow | undefined>;
}

export interface TraceabilityRow {
  questionId: string;
  anchors: {
    anchorId: string;
    factId: string;
    pageVersionIds: string[];
    pageNumbers: number[];
    uploads: { uploadId: string; sourceFileId: string; checksum: string }[];
    sourceDocument: { sourceDocumentId: string; title: string };
  }[];
}
export interface TraceabilityReads {
  trace(questionId: string): Promise<TraceabilityRow | undefined>;
}

export interface BrandContentReads {
  licensedSources(brandId: string): Promise<{ sourceDocumentId: string; title: string; type: string }[]>;
  isLicensed(brandId: string, sourceDocumentId: string): Promise<boolean>;
}

export interface ExhibitReads {
  /** Exhibits from closed sources linked to live facts, without an approved open alternative. */
  needingAlternatives(filter: SourceFilter): Promise<{ exhibitId: string; sourceDocumentId: string; type: string; caption: string; linkedFactIds: string[] }[]>;
}

/**
 * Production signals per task kind and route (R14): people judge a route's suitability from these.
 * A signal that is not measured yet is null.
 */
export interface RoutePerformanceRow {
  taskKind: AiTaskKind;
  route: AiRoute;
  role: "champion" | "shadow";
  tasks: number;
  costMicroUsd: MicroUsd;
  /** Share of spot-checked items found wrong. */
  spotCheckErrorRate: number | null;
  /** Share of drafts a curator edited before approving. */
  curatorEditRate: number | null;
  /** Share of drafts a curator rejected. */
  curatorRejectRate: number | null;
  /** Problem reports on questions produced on this route. */
  problemReports: number | null;
  /** Share of AI reviews that raised a doubt. */
  aiReviewerDoubtRate: number | null;
}
export interface RoutePerformanceReads {
  performance(taskKind?: AiTaskKind): Promise<RoutePerformanceRow[]>;
}

export interface SessionConstraints {
  types?: QuestionType[];
  difficulties?: Difficulty[];
  /** Question IDs to leave out (e.g. asked recently). */
  exclude?: string[];
  limit?: number;
}

/** Live facts a generation run may use: approved, with live anchors, per source. */
export interface SelectableFact {
  factId: string;
  approvedAt: Date | null;
  anchors: { anchorId: string; sourceDocumentId: string; pageNumbers: number[]; indexNodeId: string | null; positionType: string; tier: string; weight: number; editionLabel: string | null }[];
  questionCountBySource: Record<string, number>;
}

/** Reads on the live catalogue projection (used by public/ ContentCatalogue and generation). */
export interface CatalogueReads {
  resolveScope(brandId: string | null, scope: Scope, preference?: AnchorPreference): Promise<FactRef[]>;
  sessionBundle(brandId: string | null, sourceDocumentId: string, factIds: readonly string[], constraints: SessionConstraints): Promise<LiveQuestion[]>;
  lineage(factIds: readonly string[]): Promise<FactLineageRef[]>;
  selectableFacts(sourceDocumentIds: readonly string[] | null, factIds?: readonly string[]): Promise<SelectableFact[]>;
}

/** Every read port, as the composition root hands them to the queries. */
export interface ContentReadModels {
  pipeline: PipelineStatusReads;
  reviewQueues: ReviewQueueReads;
  workQueues: WorkQueueReads;
  coverage: CoverageReads;
  spotChecks: SpotCheckReads;
  runLog: RunLogReads;
  history: ItemHistoryReads;
  traceability: TraceabilityReads;
  brandContent: BrandContentReads;
  exhibits: ExhibitReads;
  routePerformance: RoutePerformanceReads;
  catalogue: CatalogueReads;
}
