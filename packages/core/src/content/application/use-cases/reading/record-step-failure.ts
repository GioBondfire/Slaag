import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import type { PipelineStep } from "../../../domain/sources/page-version.js";
import { commit, type Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { handleStepFailure } from "../../services/pipeline-steps.js";

const STEP_OF: Record<string, PipelineStep> = { page_reading: "read", candidate_extraction: "extract", match_judgement: "match" };

/**
 * A failed page-pipeline AI task (reading, extraction, matching): the page version goes to Failed
 * with the reason, the source's failure count rises, and RetryPolicy decides on an automatic retry.
 */
export const recordStepFailure =
  (deps: Deps) =>
  async (input: { actor: Actor; aiTaskId: string }): Promise<"retried" | "failed" | "ignored"> => {
    requireSystemOrCurator(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const task = await r.aiTasks.load(input.aiTaskId);
      const step = STEP_OF[task.kind];
      if (task.status !== "failed" || !task.failure || !step) return "ignored";
      const pv = await r.pageVersions.load(task.subject.pageVersionId as string);
      const running = { read: "reading", extract: "extracting", match: "extracted" }[step as "read" | "extract" | "match"];
      if (!pv.acceptsResults || pv.pipelineState !== running) {
        task.markIgnored();
        await commit(ctx, r.aiTasks, task);
        return "ignored";
      }
      task.markRecorded();
      await commit(ctx, r.aiTasks, task);
      return handleStepFailure(ctx, deps, pv, step, { reason: task.failure.reason, kind: task.failure.kind, providerMessage: task.failure.providerMessage }, queue);
    });
  };
