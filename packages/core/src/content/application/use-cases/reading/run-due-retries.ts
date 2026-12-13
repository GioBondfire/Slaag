import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { type Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { isPaused, resubmitStep } from "../../services/pipeline-steps.js";

/**
 * The minute sweep: resubmits failed steps whose automatic retry is due (RetryPolicy's delay,
 * stored as `retryAt`). A paused source's retries wait until it is resumed. Each page version is
 * retried in its own transaction, so one that fails does not hold back the rest. Job.
 */
export const runDueRetries =
  (deps: Deps) =>
  async (input: { actor: Actor; limit?: number }): Promise<{ retried: number; waitingOnPause: number }> => {
    requireSystem(input.actor);
    const ids = await deps.uow.run((ctx) => ctx.repos.content.pageVersions.listDueRetryIds(deps.clock.now(), input.limit ?? 50));
    let retried = 0;
    let waitingOnPause = 0;
    for (const id of ids) {
      const outcome = await withAiDispatch(deps, async (ctx, queue) => {
        const pv = await ctx.repos.content.pageVersions.load(id);
        if (!pv.retryDue(deps.clock.now())) return "skipped" as const; // retried by hand meanwhile
        if (await isPaused(ctx, pv.sourceDocumentId)) return "paused" as const;
        await resubmitStep(ctx, deps, pv, queue);
        return "retried" as const;
      });
      if (outcome === "retried") retried++;
      if (outcome === "paused") waitingOnPause++;
    }
    return { retried, waitingOnPause };
  };
