import {
  CLOSE_REVIEW_BATCH_JOB,
  COLLECT_AI_RESULTS_JOB,
  closeReviewBatchJob,
  collectAiResultsJob,
  contentEventHandlers,
  PIPELINE_STEP_JOB,
  type PipelineStepJob,
  pipelineStepJob,
} from "@slaag/core/content/adapters";
import { type DeliveredEventHandler, OutboxRelay } from "@slaag/core/shared/adapters";
import type { WorkerDeps } from "../composition.js";

export const OUTBOX_RELAY_JOB = "system.outbox-relay";

/**
 * Content's background wiring: its jobs, the AI-result poll, and its event handlers on the outbox
 * relay. Returns the relay so main.ts can also run it in a tight loop.
 */
export async function registerContent(deps: WorkerDeps): Promise<OutboxRelay> {
  const { jobs, content } = deps;
  await jobs.handle(COLLECT_AI_RESULTS_JOB, collectAiResultsJob(content));
  await jobs.schedule(COLLECT_AI_RESULTS_JOB, "* * * * *", {});
  await jobs.handle<PipelineStepJob>(PIPELINE_STEP_JOB, pipelineStepJob(content));
  await jobs.handle<{ reviewBatchId: string }>(CLOSE_REVIEW_BATCH_JOB, closeReviewBatchJob(content));
  // v1: one relay in-process for every context's handlers (fan-out through pg-boss is left).
  return new OutboxRelay(deps.db, contentEventHandlers(content) as Record<string, DeliveredEventHandler[]>);
}
