import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import { commit, type Deps } from "../../deps.js";
import { renderPages } from "./render-pages.js";

/**
 * A curator retries a failed render now (after automatic retries ran out, or without waiting for
 * the next one). Rendering costs no AI, so there is no estimate to confirm. A file whose bytes
 * changed in Drive cannot be retried: register the corrected file as a new upload (R25). Curator.
 */
export const retryRender =
  (deps: Deps) =>
  async (input: { actor: Actor; uploadId: string }): Promise<{ pageVersionIds: string[]; renderFailure?: { reason: string; retryAt?: Date } }> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const upload = await ctx.repos.content.uploads.load(input.uploadId);
      upload.prepareRenderRetry();
      await commit(ctx, ctx.repos.content.uploads, upload);
    });
    return renderPages(deps)({ actor: input.actor, uploadId: input.uploadId });
  };
