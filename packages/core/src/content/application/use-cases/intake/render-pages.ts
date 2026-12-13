import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import { RetryPolicy } from "../../../domain/ai-work/retry-policy.js";
import { PageVersion } from "../../../domain/sources/page-version.js";
import { commit, type Ctx, type Deps } from "../../deps.js";
import { sha256Hex } from "../../services/checksum.js";
import { pipelineOf, recordStepSuccess } from "../../services/pipeline-steps.js";

export const CHECKSUM_MISMATCH = "error.upload.checksum_mismatch";

type RenderResult = { pageVersionIds: string[]; renderFailure?: { reason: string; retryAt?: Date } };

/**
 * Renders an upload into page images (splitting photographed spreads) and creates one page version
 * per image, each straight to Rendered. The file is fetched and rendered outside the transaction.
 *
 * Rendering is a free step. Its failures (Drive unreachable, a renderer or storage error) are
 * recorded on the upload, since no page version exists yet: the source's failure count rises, and
 * RetryPolicy schedules a retry (1 min → 10 min → 1 h) that the worker's minute sweep runs. A file
 * whose bytes changed in Drive (R25) is recorded but never retried: a correction is a new file.
 * An upload waiting for a retry is left alone here; the sweep or a curator's retry runs it.
 * Page numbers from the upload's page ranges are assigned in file order when they add up.
 */
export const renderPages =
  (deps: Deps) =>
  async (input: { actor: Actor; uploadId: string }): Promise<RenderResult> => {
    requireSystemOrCurator(input.actor);
    const upload = await deps.uow.run((ctx) => ctx.repos.content.uploads.load(input.uploadId));
    if (upload.rendered) return { pageVersionIds: [...upload.pageVersionIds] };
    if (upload.renderFailure) return { pageVersionIds: [], renderFailure: { ...upload.renderFailure } };

    let stored: { fileIndex: number; spreadHalf: "left" | "right" | null; ref: string }[];
    try {
      const file = await deps.sources.fetch(upload.sourceFileId);
      // R25: the bytes must still be the ones registered.
      if ((await sha256Hex(file.bytes)) !== upload.checksum) return recordFailure(deps, upload.id, CHECKSUM_MISMATCH, false);
      const images = await deps.renderer.render(file.bytes);
      stored = [];
      for (const img of images) stored.push({ fileIndex: img.fileIndex, spreadHalf: img.spreadHalf, ref: await deps.media.putPrivate(img.image, img.contentType) });
    } catch (err) {
      return recordFailure(deps, upload.id, reasonOf(err), true);
    }

    const numbers = upload.snapshot().pageRanges.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i));
    const useNumbers = numbers.length === stored.length;

    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const fresh = await r.uploads.load(upload.id);
      if (fresh.rendered) return { pageVersionIds: [...fresh.pageVersionIds] };
      const ids: string[] = [];
      for (const [i, img] of stored.entries()) {
        const pv = PageVersion.register(
          deps.ids.next("pv"),
          {
            sourceDocumentId: fresh.sourceDocumentId,
            uploadId: fresh.id,
            editionLabel: fresh.editionLabel,
            fileIndex: img.fileIndex,
            spreadHalf: img.spreadHalf,
            printedPageNumber: useNumbers ? (numbers[i] ?? null) : null,
          },
          deps.clock.now(),
        );
        pv.markRendered(img.ref, deps.clock.now());
        await commit(ctx, r.pageVersions, pv);
        ids.push(pv.id);
      }
      fresh.markRendered(ids);
      await commit(ctx, r.uploads, fresh);
      await recordStepSuccess(ctx, fresh.sourceDocumentId);
      return { pageVersionIds: ids };
    });
  };

/** Records a failed render on the upload and, if RetryPolicy allows, schedules its retry. */
async function recordFailure(deps: Deps, uploadId: string, reason: string, retryable: boolean): Promise<RenderResult> {
  return deps.uow.run(async (ctx: Ctx) => {
    const r = ctx.repos.content;
    const upload = await r.uploads.load(uploadId);
    if (upload.rendered) return { pageVersionIds: [...upload.pageVersionIds] };
    const now = deps.clock.now();
    upload.failRender(reason, retryable, now);
    const pipeline = await pipelineOf(ctx, upload.sourceDocumentId);
    pipeline.recordFailure(now);
    await commit(ctx, r.sourcePipelines, pipeline);
    if (retryable) {
      const decision = RetryPolicy.decide("free", upload.renderAttempts);
      if (decision.retry) upload.scheduleRenderRetry(new Date(now.getTime() + decision.delayMs));
    }
    await commit(ctx, r.uploads, upload);
    return { pageVersionIds: [], renderFailure: { ...(upload.renderFailure as { reason: string; retryAt?: Date }) } };
  });
}

function reasonOf(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 500);
}
