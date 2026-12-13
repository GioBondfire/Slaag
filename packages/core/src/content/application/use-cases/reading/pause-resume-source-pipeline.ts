import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import { SourcePipeline } from "../../../domain/ingestion/source-pipeline.js";
import { commit, type Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { proposeMatches, submitExtraction, submitReading } from "../../services/pipeline-steps.js";

/** Resumes a paused source pipeline and resubmits the steps that were waiting on it. Curator. */
export const resumeSourcePipeline =
  (deps: Deps) =>
  async (input: { actor: Actor; sourceDocumentId: string }): Promise<{ resubmitted: number }> => {
    requireCurator(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const pipeline = (await r.sourcePipelines.find(input.sourceDocumentId)) ?? SourcePipeline.start(input.sourceDocumentId);
      pipeline.resume(deps.clock.now());
      await commit(ctx, r.sourcePipelines, pipeline);
      let resubmitted = 0;
      for (const pv of await r.pageVersions.listCurrentBySource(input.sourceDocumentId)) {
        if (pv.pipelineState === "rendered" && (await submitReading(ctx, deps, pv, queue))) resubmitted++;
        else if (pv.pipelineState === "read" && (await submitExtraction(ctx, deps, pv, queue))) resubmitted++;
        else if (pv.pipelineState === "extracted" && (await proposeMatches(ctx, deps, pv, queue)) !== "skipped") resubmitted++;
      }
      return { resubmitted };
    });
  };
