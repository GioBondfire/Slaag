import type { RandomSource } from "../../../shared/ports/random.js";
import { isMechanical, type QuestionType } from "../../public/catalogue-contract/question-types.js";
import { ContentSettings } from "../content-settings.js";
import type { ReviewerModeValue } from "./reviewer-mode.js";
import type { ItemKind } from "./versioned-item.js";

/** Where a new or changed item goes for review. */
export type ReviewRoute = "ai_review" | "curator_queue" | "review_batch";

/**
 * Review policies per item type (ARCHITECTURE.md › review and versioning):
 * - AI review mode: every item gets an independent AI check; confident → auto-approved,
 *   doubtful → curator queue. When auto-approval is paused for (textbook, kind), new items go
 *   straight to the curator queue (AC-C34).
 * - Curator review mode: Gate 1 full for fact cores; light review for anchors and link sets;
 *   Gate 2 full for judgement types and a sampled ReviewBatch for mechanical types.
 * Placement versions are auto-approved and never routed here.
 */
export const ReviewPolicies = {
  route(input: { mode: ReviewerModeValue; itemKind: ItemKind; questionType?: QuestionType; autoApprovalPaused: boolean }): ReviewRoute {
    if (input.mode === "ai_review") return input.autoApprovalPaused ? "curator_queue" : "ai_review";
    if (input.itemKind === "question" && input.questionType && isMechanical(input.questionType)) return "review_batch";
    return "curator_queue";
  },

  afterAiVerdict(verdict: "confident" | "doubtful", autoApprovalPaused: boolean): "auto_approve" | "curator_queue" {
    return verdict === "confident" && !autoApprovalPaused ? "auto_approve" : "curator_queue";
  },

  spotCheckRate(itemKind: ItemKind, questionType?: QuestionType): number {
    if (itemKind === "question" && questionType && !isMechanical(questionType)) return ContentSettings.review.spotCheckRateWrittenQuestions;
    return ContentSettings.review.spotCheckRate[itemKind];
  },

  /** Whether one auto-approved item is drawn into the spot-check queue. */
  drawForSpotCheck(rate: number, random: RandomSource): boolean {
    return random.next() < rate;
  },
};
