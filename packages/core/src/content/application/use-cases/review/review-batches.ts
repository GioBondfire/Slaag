import { type Actor, actorRef, requireCurator, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { ReviewBatch } from "../../../domain/questions/review-batch.js";
import type { QuestionContent } from "../../../domain/questions/question.js";
import { type Ctx, commit, type Deps } from "../../deps.js";
import { SYSTEM_REF } from "../../services/ai-dispatch.js";
import { recalculate } from "../../services/catalogue-recalculation.js";
import { closeReportsFixedByNewVersion } from "../../services/problem-reports.js";

/**
 * On GenerationRunCompleted: groups the run's questions waiting in the review-batch queue by
 * source document and opens one review batch each, with its random sample. Event handler.
 */
export const openReviewBatches =
  (deps: Deps) =>
  async (input: { actor: Actor; generationRunId: string }): Promise<{ batchIds: string[] }> => {
    requireSystemOrCurator(input.actor);
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const bySource = new Map<string, string[]>();
      for (const q of await r.questions.listByGenerationRun(input.generationRunId)) {
        const v = q.item.openDraft;
        if (v?.state === "in_review" && v.queue === "review_batch") bySource.set(q.sourceDocumentId, [...(bySource.get(q.sourceDocumentId) ?? []), q.id]);
      }
      const ids: string[] = [];
      for (const [src, questionIds] of bySource) {
        const id = ReviewBatch.batchId(input.generationRunId, src);
        if (await r.reviewBatches.find(id)) continue;
        await commit(ctx, r.reviewBatches, ReviewBatch.open(input.generationRunId, src, questionIds, deps.random, deps.clock.now()));
        ids.push(id);
      }
      return { batchIds: ids };
    });
  };

async function closeIfReady(ctx: Ctx, deps: Deps, batch: ReviewBatch): Promise<"passed" | "failed" | null> {
  const r = ctx.repos.content;
  const outcome = batch.close(deps.clock.now());
  await commit(ctx, r.reviewBatches, batch);
  if (!outcome) return null;
  for (const id of batch.questionIds) {
    if (batch.isSampled(id)) continue;
    const q = await r.questions.load(id);
    const v = q.item.openDraft;
    if (!v || v.state !== "in_review") continue;
    if (outcome === "passed") {
      q.approve(v.number, SYSTEM_REF, deps.clock.now(), { approval: "review_batch" });
      await closeReportsFixedByNewVersion(ctx, q, SYSTEM_REF, deps.clock.now());
    } else q.requeue(v.number, "curator_queue", SYSTEM_REF, deps.clock.now(), [`review_batch_failed:${batch.id}`]);
    await commit(ctx, r.questions, q);
    if (outcome === "passed") await recalculate(ctx, deps, "question", id);
  }
  return outcome;
}

/**
 * A curator reviews one sampled question of a batch (AC-C15d): pass approves it (with any edits),
 * fail rejects it. Once every sample has a verdict the batch closes: at ≥95% pass the rest are
 * approved together; otherwise the rest go to the curator queue one by one. Curator.
 */
export const reviewSampledQuestion =
  (deps: Deps) =>
  async (input: {
    actor: Actor;
    reviewBatchId: string;
    questionId: string;
    verdict: "pass" | "fail";
    edits?: QuestionContent;
    reason?: string;
  }): Promise<{ batch: "open" | "passed" | "failed" }> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const batch = await r.reviewBatches.load(input.reviewBatchId);
      batch.recordVerdict(input.questionId, input.verdict);
      const q = await r.questions.load(input.questionId);
      const v = q.item.openDraft;
      invariant(v, "error.review_batch.question_not_open", { questionId: q.id });
      if (input.verdict === "pass") {
        q.approve(v.number, by, deps.clock.now(), { approval: "curator", ...(input.edits ? { edits: input.edits } : {}) });
        await closeReportsFixedByNewVersion(ctx, q, by, deps.clock.now());
      } else q.reject(v.number, by, deps.clock.now(), input.reason ?? "review_batch_sample_failed");
      await commit(ctx, r.questions, q);
      if (input.verdict === "pass") await recalculate(ctx, deps, "question", q.id);
      return { batch: (await closeIfReady(ctx, deps, batch)) ?? "open" };
    });
  };

/** The scheduled job closes batches whose samples are all reviewed (safety net). Job. */
export const closeReviewBatch =
  (deps: Deps) =>
  async (input: { actor: Actor; reviewBatchId: string }): Promise<{ batch: "open" | "passed" | "failed" }> => {
    requireSystemOrCurator(input.actor);
    return deps.uow.run(async (ctx) => {
      const batch = await ctx.repos.content.reviewBatches.load(input.reviewBatchId);
      return { batch: (await closeIfReady(ctx, deps, batch)) ?? "open" };
    });
  };
