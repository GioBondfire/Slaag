import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import type { Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { proposeMatches, submitExtraction, submitReading } from "../../services/pipeline-steps.js";

/**
 * Pipeline progression: submits the next step for a page version from where it stands
 * (Rendered → SubmitPageReading, Read → SubmitExtraction, Extracted → ProposeMatches).
 * Called by the event handlers on PageVersionRendered, PageVersionRead and CandidatesExtracted,
 * and after a resume. Idempotent: does nothing in any other state or while the source is paused.
 */
export const advancePipeline =
  (deps: Deps) =>
  async (input: { actor: Actor; pageVersionId: string }): Promise<string> => {
    requireSystemOrCurator(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const pv = await ctx.repos.content.pageVersions.load(input.pageVersionId);
      switch (pv.pipelineState) {
        case "rendered":
          return (await submitReading(ctx, deps, pv, queue)) ? "reading_submitted" : "skipped";
        case "read":
          return (await submitExtraction(ctx, deps, pv, queue)) ? "extraction_submitted" : "skipped";
        case "extracted":
          return proposeMatches(ctx, deps, pv, queue);
        default:
          return "skipped";
      }
    });
  };
