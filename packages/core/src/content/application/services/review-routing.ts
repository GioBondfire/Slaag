import type { AiTask } from "../../domain/ingestion/ai-task.js";
import type { QuestionType } from "../../public/catalogue-contract/question-types.js";
import { ReviewPolicies, type ReviewRoute } from "../../domain/review/review-policies.js";
import { ReviewerMode, reviewerModeId } from "../../domain/review/reviewer-mode.js";
import { SpotCheckTally } from "../../domain/review/spot-check.js";
import type { ItemKind } from "../../domain/review/versioned-item.js";
import type { Ctx, Deps } from "../deps.js";
import type { ContentAiTasks } from "../ports/content-ai.js";
import { queueAiTask } from "./ai-dispatch.js";

export interface ReviewSubject {
  /** Kind used for reviewer mode and spot-check tallies; candidates count as fact cores. */
  itemKind: ItemKind;
  sourceDocumentId: string | null;
  subject: string | null;
  questionType?: QuestionType;
}

/** Reviewer mode for a textbook, else its subject, else AI review (year-1 default). */
export async function reviewerModeFor(ctx: Ctx, s: Pick<ReviewSubject, "sourceDocumentId" | "subject">) {
  const repo = ctx.repos.content.reviewerModes;
  const bySource = s.sourceDocumentId ? await repo.find(reviewerModeId({ kind: "source_document", sourceDocumentId: s.sourceDocumentId })) : undefined;
  const bySubject = s.subject ? await repo.find(reviewerModeId({ kind: "subject", subject: s.subject })) : undefined;
  return ReviewerMode.resolve(bySource?.mode, bySubject?.mode);
}

export async function autoApprovalPaused(ctx: Ctx, sourceDocumentId: string | null, itemKind: ItemKind): Promise<boolean> {
  if (!sourceDocumentId) return false;
  const tally = await ctx.repos.content.spotCheckTallies.find(SpotCheckTally.tallyId(sourceDocumentId, itemKind));
  return tally?.paused ?? false;
}

/** Decides where a new or changed item goes for review (policy in the domain; lookups here). */
export async function chooseReviewRoute(ctx: Ctx, s: ReviewSubject): Promise<ReviewRoute> {
  const mode = await reviewerModeFor(ctx, s);
  const paused = await autoApprovalPaused(ctx, s.sourceDocumentId, s.itemKind);
  return ReviewPolicies.route({ mode, itemKind: s.itemKind, autoApprovalPaused: paused, ...(s.questionType ? { questionType: s.questionType } : {}) });
}

/** Queues the independent AI check for one item version (SubmitAiReview). */
export async function queueAiReview(
  ctx: Ctx,
  deps: Deps,
  review: { reviewKind: ContentAiTasks["ai_review"]["input"]["itemKind"]; itemId: string; version: number; item: unknown; pageImageRef: string | null; facts: { factId: string; statement: string }[]; sourceDocumentId: string | null },
): Promise<AiTask> {
  return queueAiTask(ctx, deps, {
    kind: "ai_review",
    subject: { reviewKind: review.reviewKind, itemId: review.itemId, version: String(review.version), sourceDocumentId: review.sourceDocumentId ?? "" },
    subjectKey: `${review.reviewKind}:${review.itemId}:${review.version}`,
    attempt: 1,
    input: { itemKind: review.reviewKind, item: review.item, pageImageRef: review.pageImageRef, facts: review.facts },
    urgency: "batch",
  });
}
