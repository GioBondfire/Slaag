import type { Exhibit } from "../../domain/facts/exhibit.js";
import type { Fact } from "../../domain/facts/fact.js";
import type { FactLinkSet } from "../../domain/facts/fact-link-set.js";
import type { SourceAnchor } from "../../domain/facts/source-anchor.js";
import type { AiRoutingTable } from "../../domain/ai-work/ai-routing-table.js";
import type { AiTask } from "../../domain/ai-work/ai-task.js";
import type { FactCandidate } from "../../domain/ingestion/fact-candidate.js";
import type { SourcePipeline } from "../../domain/ingestion/source-pipeline.js";
import type { GenerationRun } from "../../domain/questions/generation-run.js";
import type { Question } from "../../domain/questions/question.js";
import type { ProblemReport } from "../../domain/questions/problem-report.js";
import type { ReviewBatch } from "../../domain/questions/review-batch.js";
import type { ReviewerMode } from "../../domain/review/reviewer-mode.js";
import type { SpotCheck, SpotCheckTally } from "../../domain/review/spot-check.js";
import type { BrandContentLicence } from "../../domain/sources/brand-content-licence.js";
import type { IndexTree } from "../../domain/sources/index-tree.js";
import type { Page } from "../../domain/sources/page.js";
import type { PageVersion } from "../../domain/sources/page-version.js";
import type { Series } from "../../domain/sources/series.js";
import type { SourceDocument } from "../../domain/sources/source-document.js";
import type { Standard } from "../../domain/standards/standard.js";
import type { Upload } from "../../domain/sources/upload.js";
import type { StandardNode } from "../../domain/standards/standard-node.js";
import type { StandardNodeCandidate } from "../../domain/standards/standard-node-candidate.js";
import type { CatalogueProjection } from "./catalogue-projection.js";

/**
 * WRITE side: one repository per aggregate. `save` performs an optimistic version check
 * (the aggregate's stored revision must still be current) and throws ConcurrencyConflict otherwise.
 * Finders return whole aggregates; screens use the read ports instead.
 */
export interface Repository<A> {
  find(id: string): Promise<A | undefined>;
  /** Throws NotFound. */
  load(id: string): Promise<A>;
  save(aggregate: A): Promise<void>;
}

export interface SeriesRepository extends Repository<Series> {
  findByName(name: string): Promise<Series | undefined>;
}
export interface UploadRepository extends Repository<Upload> {
  /** Uploads registered from this Drive file (one per distinct checksum). */
  listByFile(sourceFileId: string): Promise<Upload[]>;
  /** Uploads whose automatic render retry is due, oldest first. */
  listDueRenderRetryIds(now: Date, limit: number): Promise<string[]>;
}
export interface PageVersionRepository extends Repository<PageVersion> {
  listByUpload(uploadId: string): Promise<PageVersion[]>;
  /** Current (not superseded) page versions of a source document. */
  listCurrentBySource(sourceDocumentId: string): Promise<PageVersion[]>;
  /** Neighbouring current page versions (by printed page number and edition), for extraction context. */
  listNeighbours(pageVersion: PageVersion, distance: number): Promise<PageVersion[]>;
  /** Failed page versions whose automatic retry is due, oldest first. */
  listDueRetryIds(now: Date, limit: number): Promise<string[]>;
}
export interface FactCandidateRepository extends Repository<FactCandidate> {
  listByPageVersion(pageVersionId: string): Promise<FactCandidate[]>;
}
export interface FactRepository extends Repository<Fact> {
  listByIds(ids: readonly string[]): Promise<Fact[]>;
}
export interface AnchorRepository extends Repository<SourceAnchor> {
  listByFact(factId: string): Promise<SourceAnchor[]>;
  listByPageVersion(pageVersionId: string): Promise<SourceAnchor[]>;
  listBySource(sourceDocumentId: string): Promise<SourceAnchor[]>;
  /** Anchors whose (live or draft) standard references include one of these nodes. */
  listByStandardNodes(nodeIds: readonly string[], language: string, subject: string): Promise<SourceAnchor[]>;
}
export interface LinkSetRepository extends Repository<FactLinkSet> {
  /** Link sets of other facts with a live or draft link pointing at one of these facts. */
  listPointingAt(factIds: readonly string[]): Promise<FactLinkSet[]>;
}
export interface ExhibitRepository extends Repository<Exhibit> {
  listByPageVersion(pageVersionId: string): Promise<Exhibit[]>;
  listBySource(sourceDocumentId: string): Promise<Exhibit[]>;
  listByFact(factId: string): Promise<Exhibit[]>;
}
export interface QuestionRepository extends Repository<Question> {
  listByFact(factId: string): Promise<Question[]>;
  listByAnchor(anchorId: string): Promise<Question[]>;
  listByGenerationRun(generationRunId: string): Promise<Question[]>;
  listByExhibit(exhibitId: string): Promise<Question[]>;
}
export interface GenerationRunRepository extends Repository<GenerationRun> {
  latestCompletedAt(): Promise<Date | undefined>;
}
export interface ProblemReportRepository extends Repository<ProblemReport> {
  listOpenByQuestion(questionId: string): Promise<ProblemReport[]>;
  /** A report the same account already filed with this client report ID (a retry). */
  findByClientReportId(accountId: string, clientReportId: string): Promise<ProblemReport | undefined>;
}
export interface StandardNodeRepository extends Repository<StandardNode> {
  listByStandard(standardId: string): Promise<StandardNode[]>;
}
export interface StandardNodeCandidateRepository extends Repository<StandardNodeCandidate> {
  listBySourceDocument(sourceDocumentId: string): Promise<StandardNodeCandidate[]>;
}
export interface AiTaskRepository extends Repository<AiTask> {
  /** Collected but not yet recorded (re-dispatched after a crash between collect and record). */
  listUnrecorded(limit: number): Promise<AiTask[]>;
  /** Queued but not yet handed to ContentAI (submission happens after commit; retried by a sweep). */
  listQueued(limit: number): Promise<AiTask[]>;
  /** Any task still waiting to be submitted, collected or recorded (cheap: the 5-second poll asks it). */
  hasOutstanding(): Promise<boolean>;
}
export interface SpotCheckRepository extends Repository<SpotCheck> {
  findForItem(itemKind: string, itemId: string, version: number): Promise<SpotCheck | undefined>;
}

/** Content's repositories, bound to one transaction by the UnitOfWork. */
export interface ContentRepositories {
  series: SeriesRepository;
  sourceDocuments: Repository<SourceDocument>;
  indexTrees: Repository<IndexTree>;
  uploads: UploadRepository;
  pages: Repository<Page>;
  pageVersions: PageVersionRepository;
  sourcePipelines: Repository<SourcePipeline>;
  brandLicences: Repository<BrandContentLicence>;
  standards: Repository<Standard>;
  standardNodes: StandardNodeRepository;
  standardNodeCandidates: StandardNodeCandidateRepository;
  factCandidates: FactCandidateRepository;
  aiTasks: AiTaskRepository;
  aiRoutingTable: Repository<AiRoutingTable>;
  facts: FactRepository;
  anchors: AnchorRepository;
  linkSets: LinkSetRepository;
  exhibits: ExhibitRepository;
  questions: QuestionRepository;
  generationRuns: GenerationRunRepository;
  reviewBatches: Repository<ReviewBatch>;
  reviewerModes: Repository<ReviewerMode>;
  spotChecks: SpotCheckRepository;
  spotCheckTallies: Repository<SpotCheckTally>;
  problemReports: ProblemReportRepository;
  /** The live catalogue projection, written in the same transaction as the change. */
  catalogue: CatalogueProjection;
}
