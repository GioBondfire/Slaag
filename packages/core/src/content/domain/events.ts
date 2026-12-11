import type { DomainEvent } from "../../shared/kernel/domain-event.js";
import type { EditImpact } from "./review/edit-impact.js";
import type { HoldReason } from "./review/hold.js";
import type { ItemKind } from "./review/versioned-item.js";

/**
 * Every Content domain event (CONTENT-CONTEXT.md § 4.4), internal and published.
 * Payloads hold IDs and plain values only. `FactsMerged`, `FactSplit` and
 * `BrandContentLicenceChanged` are re-exported from public/events.ts for other contexts.
 */
export interface ContentEventPayloads {
  UploadRegistered: { uploadId: string; sourceDocumentId: string };
  PageVersionRendered: { pageVersionId: string; sourceDocumentId: string };
  PageVersionRead: { pageVersionId: string; sourceDocumentId: string; readable: boolean };
  PageFlaggedForRephoto: { pageVersionId: string; sourceDocumentId: string; reasons: string[] };
  PageVersionSuperseded: { oldPageVersionId: string; newPageVersionId: string; sourceDocumentId: string };
  PageVersionFailed: { pageVersionId: string; sourceDocumentId: string; step: string; reason: string };
  SourcePipelinePaused: { sourceDocumentId: string; consecutiveFailures: number };
  SourcePipelineResumed: { sourceDocumentId: string };
  IndexProposalRecorded: { sourceDocumentId: string; indexTreeId: string };
  IndexTreeConfirmed: { sourceDocumentId: string; indexTreeId: string; revision: number };
  IndexTreeCorrected: { sourceDocumentId: string; indexTreeId: string; revision: number };
  CandidatesExtracted: { pageVersionId: string; candidateIds: string[] };
  MatchProposalsRecorded: { pageVersionId: string; candidateIds: string[] };
  FactCandidateResolved: {
    candidateId: string;
    outcome: "approved_as_new_fact" | "match_accepted" | "combined" | "rejected";
    factId?: string;
    anchorId?: string;
  };
  VersionApproved: {
    itemKind: ItemKind;
    itemId: string;
    version: number;
    editImpact?: EditImpact;
    /** For questions: the generation run that created it, if any. */
    generationRunId?: string;
  };
  ItemHeld: { itemKind: ItemKind; itemId: string; reason: HoldReason };
  ItemReleased: { itemKind: ItemKind; itemId: string; reason: HoldReason };
  ItemRetired: { itemKind: ItemKind; itemId: string; reason: string };
  FactsMerged: { from: string[]; into: string; editImpact: EditImpact };
  FactSplit: { from: string; into: string[]; editImpact: EditImpact };
  GenerationRunCompleted: { generationRunId: string; perSource: Record<string, { created: number }> };
  ReviewBatchPassed: { reviewBatchId: string };
  ReviewBatchFailed: { reviewBatchId: string };
  ProblemReportThresholdReached: { questionId: string; openReports: number };
  StandardTreeConfirmed: { standardId: string; sourceDocumentId: string; language: string };
  ExhibitChanged: { exhibitId: string };
  ExhibitAlternativeApproved: { exhibitId: string; version: number };
  /** What learners may see of an exhibit may have changed; its public copy is synced after commit (R16). */
  ExhibitMediaChanged: { exhibitId: string };
  BrandContentLicenceChanged: { brandId: string; sourceDocumentId: string; change: "granted" | "revoked" };
  AiReviewCompleted: { itemKind: ItemKind; itemId: string; version: number; verdict: "confident" | "doubtful"; reasons: string[] };
  AutoApprovalPaused: { sourceDocumentId: string; itemKind: ItemKind; errorRate: number; checks: number };
  AutoApprovalResumed: { sourceDocumentId: string; itemKind: ItemKind };
}

export type ContentEventType = keyof ContentEventPayloads;

export type ContentEvent<T extends ContentEventType = ContentEventType> = DomainEvent<T, ContentEventPayloads[T]>;

export function contentEvent<T extends ContentEventType>(type: T, occurredAt: Date, payload: ContentEventPayloads[T]): ContentEvent<T> {
  return { type, occurredAt, payload };
}

/**
 * The order key of each event: the aggregate that raised it. The outbox delivers events with the
 * same key in order and lets other keys pass, so one event that keeps failing holds back only its
 * own aggregate (an upload, a page version, an item…), not the whole pipeline.
 */
const ORDER_KEYS: { [T in ContentEventType]: (p: ContentEventPayloads[T]) => string } = {
  UploadRegistered: (p) => `upload:${p.uploadId}`,
  PageVersionRendered: (p) => `page_version:${p.pageVersionId}`,
  PageVersionRead: (p) => `page_version:${p.pageVersionId}`,
  PageFlaggedForRephoto: (p) => `page_version:${p.pageVersionId}`,
  PageVersionSuperseded: (p) => `page_version:${p.oldPageVersionId}`,
  PageVersionFailed: (p) => `page_version:${p.pageVersionId}`,
  CandidatesExtracted: (p) => `page_version:${p.pageVersionId}`,
  MatchProposalsRecorded: (p) => `page_version:${p.pageVersionId}`,
  SourcePipelinePaused: (p) => `source_pipeline:${p.sourceDocumentId}`,
  SourcePipelineResumed: (p) => `source_pipeline:${p.sourceDocumentId}`,
  IndexProposalRecorded: (p) => `index_tree:${p.indexTreeId}`,
  IndexTreeConfirmed: (p) => `index_tree:${p.indexTreeId}`,
  IndexTreeCorrected: (p) => `index_tree:${p.indexTreeId}`,
  FactCandidateResolved: (p) => `fact_candidate:${p.candidateId}`,
  VersionApproved: (p) => `${p.itemKind}:${p.itemId}`,
  ItemHeld: (p) => `${p.itemKind}:${p.itemId}`,
  ItemReleased: (p) => `${p.itemKind}:${p.itemId}`,
  ItemRetired: (p) => `${p.itemKind}:${p.itemId}`,
  AiReviewCompleted: (p) => `${p.itemKind}:${p.itemId}`,
  FactsMerged: (p) => `fact:${p.into}`,
  FactSplit: (p) => `fact:${p.from}`,
  GenerationRunCompleted: (p) => `generation_run:${p.generationRunId}`,
  ReviewBatchPassed: (p) => `review_batch:${p.reviewBatchId}`,
  ReviewBatchFailed: (p) => `review_batch:${p.reviewBatchId}`,
  ProblemReportThresholdReached: (p) => `question:${p.questionId}`,
  StandardTreeConfirmed: (p) => `standard:${p.standardId}`,
  ExhibitChanged: (p) => `exhibit:${p.exhibitId}`,
  ExhibitAlternativeApproved: (p) => `exhibit:${p.exhibitId}`,
  ExhibitMediaChanged: (p) => `exhibit:${p.exhibitId}`,
  BrandContentLicenceChanged: (p) => `brand_content_licence:${p.brandId}:${p.sourceDocumentId}`,
  AutoApprovalPaused: (p) => `auto_approval:${p.sourceDocumentId}:${p.itemKind}`,
  AutoApprovalResumed: (p) => `auto_approval:${p.sourceDocumentId}:${p.itemKind}`,
};

export function contentEventOrderKey(event: DomainEvent): string {
  const key = ORDER_KEYS[event.type as ContentEventType] as ((p: unknown) => string) | undefined;
  return key ? key(event.payload) : `content:${event.type}`;
}
