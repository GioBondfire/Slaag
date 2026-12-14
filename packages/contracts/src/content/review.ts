import { z } from "zod";
import { AiTaskKind, EditImpact, Id, ItemKind, QuestionContent, SourceFilter } from "./common.js";

export const ReviewQueueKind = z.enum(["candidates", "fact_cores", "anchors", "link_sets", "questions", "sampled_questions", "problem_reports", "spot_checks"]);
export const ReviewQueueInput = z.object({ kind: ReviewQueueKind, filter: SourceFilter });
export const ReviewSampledQuestionInput = z.object({
  reviewBatchId: Id,
  questionId: Id,
  verdict: z.enum(["pass", "fail"]),
  reason: z.string().optional(),
  edits: QuestionContent.optional(),
});
export const ReviewItemVersionInput = z.object({
  itemKind: ItemKind,
  itemId: Id,
  version: z.number().int().min(1),
  decision: z.discriminatedUnion("verdict", [
    // Edits are the item kind's content shape; the use case validates them per kind.
    z.object({ verdict: z.literal("approve"), edits: z.unknown().optional(), editImpact: EditImpact.optional() }),
    z.object({ verdict: z.literal("reject"), reason: z.string().min(1) }),
  ]),
});
export const RetireItemInput = z.object({ itemKind: ItemKind, itemId: Id, reason: z.string().min(1) });
export const SetReviewerModeInput = z.object({
  mode: z.enum(["ai_review", "curator_review"]),
  scope: z.discriminatedUnion("kind", [z.object({ kind: z.literal("source_document"), sourceDocumentId: Id }), z.object({ kind: z.literal("subject"), subject: z.string().min(1) })]),
});
export const RecordSpotCheckInput = z.object({ spotCheckId: Id, verdict: z.enum(["pass", "fail"]), errorType: z.string().optional() });
export const SetAutoApprovalInput = z.object({ sourceDocumentId: Id, itemKind: ItemKind, paused: z.boolean() });
export const ReleaseHoldInput = z.object({ itemKind: ItemKind, itemId: Id, reason: z.enum(["problem_reports", "material_edit_awaiting_review"]) });
export const ResolveProblemReportsInput = z.object({ questionId: Id, outcome: z.enum(["released", "edited", "retired"]), reason: z.string().optional() });
export const ItemHistoryInput = z.object({ itemKind: ItemKind, itemId: Id });
export const TraceabilityInput = z.object({ questionId: Id });
export const FilterInput = z.object({ filter: SourceFilter });

const Route = z.object({ provider: z.string().min(1), model: z.string().min(1), promptVersion: z.string().min(1) });
export const SetAiRouteInput = z.object({ kind: AiTaskKind, route: Route });
export const SetShadowRouteInput = z.object({ kind: AiTaskKind, shadow: z.object({ route: Route, sampleRate: z.number().min(0).max(1) }).nullable() });
export const RoutePerformanceInput = z.object({ kind: AiTaskKind.optional() });
export const AiProviderHoldsInput = z.object({});
export const ResumeAiProviderInput = z.object({ provider: z.string().min(1) });
export const BrandContentInput = z.object({ brandId: Id });
export const RebuildLiveCatalogueInput = z.object({ sourceDocumentIds: z.array(Id) });
