import type { ActorRef } from "../../../shared/kernel/actor.js";
import type { AiTask } from "../../domain/ingestion/ai-task.js";
import type { ReviewRoute } from "../../domain/review/review-policies.js";
import type { VersionedAggregate } from "../../domain/review/versioned-aggregate.js";
import type { Ctx, Deps } from "../deps.js";
import type { ContentAiTasks } from "../ports/content-ai.js";
import { chooseReviewRoute, queueAiReview, type ReviewSubject } from "./review-routing.js";

/**
 * Submits an open version for review: the review policy picks the queue; under AI review the
 * independent AI check is queued too (SubmitAiReview). The caller saves the aggregate.
 */
export async function submitForReview(
  ctx: Ctx,
  deps: Deps,
  // biome-ignore lint: any aggregate kind
  aggregate: VersionedAggregate<any, any>,
  version: number,
  subject: ReviewSubject,
  by: ActorRef,
  ai: { reviewKind: ContentAiTasks["ai_review"]["input"]["itemKind"]; pageImageRef: string | null; facts: { factId: string; statement: string }[] },
  queueTask: (t: AiTask) => void,
  opts: { outsideGenerationRun?: boolean } = {},
): Promise<ReviewRoute> {
  const chosen = await chooseReviewRoute(ctx, subject);
  // Review batches belong to generation runs; a single question outside one goes to the curator.
  const route = chosen === "review_batch" && opts.outsideGenerationRun ? "curator_queue" : chosen;
  aggregate.submit(version, by, deps.clock.now(), route);
  if (route === "ai_review") {
    const item = aggregate.item.version(version).content;
    queueTask(
      await queueAiReview(ctx, deps, {
        reviewKind: ai.reviewKind,
        itemId: aggregate.id,
        version,
        item,
        pageImageRef: ai.pageImageRef,
        facts: ai.facts,
        sourceDocumentId: subject.sourceDocumentId,
      }),
    );
  }
  return route;
}
