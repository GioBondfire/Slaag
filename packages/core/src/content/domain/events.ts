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
