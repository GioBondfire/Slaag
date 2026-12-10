import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { ContentApplication } from "../../../application/content-application.js";

export const CLOSE_REVIEW_BATCH_JOB = "content.close-review-batch";

/** Safety net: closes a review batch whose samples are all reviewed (normally closed by the last verdict). */
export const closeReviewBatchJob = (content: ContentApplication) => async (job: { reviewBatchId: string }) =>
  content.closeReviewBatch({ actor: SYSTEM("content-review"), reviewBatchId: job.reviewBatchId });
