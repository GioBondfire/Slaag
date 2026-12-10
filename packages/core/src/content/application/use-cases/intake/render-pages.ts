import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import { PageVersion } from "../../../domain/sources/page-version.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { commit, type Deps } from "../../deps.js";
import { sha256Hex } from "../../services/checksum.js";

/**
 * Renders an upload into page images (splitting photographed spreads) and creates one page version
 * per image, each straight to Rendered. Rendering is a free step: the file is fetched and rendered
 * outside the transaction, so a failure leaves nothing behind and the job retries it.
 * Page numbers from the upload's page ranges are assigned in file order when they add up.
 */
export const renderPages =
  (deps: Deps) =>
  async (input: { actor: Actor; uploadId: string }): Promise<{ pageVersionIds: string[] }> => {
    requireSystemOrCurator(input.actor);
    const upload = await deps.uow.run((ctx) => ctx.repos.content.uploads.load(input.uploadId));
    if (upload.rendered) return { pageVersionIds: [...upload.pageVersionIds] };
    const file = await deps.sources.fetch(upload.sourceFileId);
    // R25: the bytes must still be the ones registered; a mismatch is flagged as a step failure.
    invariant((await sha256Hex(file.bytes)) === upload.checksum, "error.upload.checksum_mismatch", { uploadId: upload.id });
    const images = await deps.renderer.render(file.bytes);
    const stored: { fileIndex: number; spreadHalf: "left" | "right" | null; ref: string }[] = [];
    for (const img of images) stored.push({ fileIndex: img.fileIndex, spreadHalf: img.spreadHalf, ref: await deps.media.putPrivate(img.image, img.contentType) });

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
      return { pageVersionIds: ids };
    });
  };
