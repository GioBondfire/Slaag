import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { commit, type Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { isPaused, resubmitStep } from "../../services/pipeline-steps.js";
import { renderPages } from "../intake/render-pages.js";

/**
 * The minute sweep: runs again every failed step whose automatic retry is due (RetryPolicy's delay,
 * stored as `retryAt`): renders of uploads, then steps of page versions. A paused source's retries
 * wait until it is resumed. Each one runs in its own transaction, so one that fails again does not
 * hold back the rest. Job.
 */
export const runDueRetries =
  (deps: Deps) =>
  async (input: { actor: Actor; limit?: number }): Promise<{ retried: number; waitingOnPause: number }> => {
    requireSystem(input.actor);
    const limit = input.limit ?? 50;
    let retried = 0;
    let waitingOnPause = 0;
    const count = (outcome: "retried" | "paused" | "skipped") => {
      if (outcome === "retried") retried++;
      if (outcome === "paused") waitingOnPause++;
    };

    const uploadIds = await deps.uow.run((ctx) => ctx.repos.content.uploads.listDueRenderRetryIds(deps.clock.now(), limit));
    for (const id of uploadIds) {
      const outcome = await deps.uow.run(async (ctx) => {
        const upload = await ctx.repos.content.uploads.load(id);
        if (!upload.renderRetryDue(deps.clock.now())) return "skipped" as const; // retried by hand meanwhile
        if (await isPaused(ctx, upload.sourceDocumentId)) return "paused" as const;
        upload.prepareRenderRetry();
        await commit(ctx, ctx.repos.content.uploads, upload);
        return "retried" as const;
      });
      // Rendering fetches the file outside a transaction; a new failure is recorded on the upload.
      if (outcome === "retried") await renderPages(deps)({ actor: input.actor, uploadId: id });
      count(outcome);
    }

    const pageVersionIds = await deps.uow.run((ctx) => ctx.repos.content.pageVersions.listDueRetryIds(deps.clock.now(), limit));
    for (const id of pageVersionIds) {
      count(
        await withAiDispatch(deps, async (ctx, queue) => {
          const pv = await ctx.repos.content.pageVersions.load(id);
          if (!pv.retryDue(deps.clock.now())) return "skipped" as const;
          if (await isPaused(ctx, pv.sourceDocumentId)) return "paused" as const;
          await resubmitStep(ctx, deps, pv, queue);
          return "retried" as const;
        }),
      );
    }
    return { retried, waitingOnPause };
  };
