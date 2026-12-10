import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { ContentApplication } from "../../../application/content-application.js";

export const PIPELINE_STEP_JOB = "content.pipeline-step";

export type PipelineStepJob = { step: "render"; uploadId: string } | { step: "advance"; pageVersionId: string };

/**
 * A delayed pipeline step (free-step retries with back-off, and steps re-queued after a resume).
 * Render and advance are idempotent, so a duplicate job does nothing.
 */
export const pipelineStepJob = (content: ContentApplication) => async (job: PipelineStepJob) => {
  const actor = SYSTEM("content-pipeline");
  if (job.step === "render") return content.renderPages({ actor, uploadId: job.uploadId });
  return content.advancePipeline({ actor, pageVersionId: job.pageVersionId });
};
