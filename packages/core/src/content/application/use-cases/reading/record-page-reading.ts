import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import { Exhibit } from "../../../domain/facts/exhibit.js";
import { commit, type Deps } from "../../deps.js";
import type { TaskOutput } from "../../ports/content-ai.js";
import { loadForRecording, provenanceOf, SYSTEM_REF, withAiDispatch } from "../../services/ai-dispatch.js";
import { attachToPage } from "../../services/page-attachment.js";
import { recordStepSuccess } from "../../services/pipeline-steps.js";
import { placePageVersion } from "../../services/placement.js";
import { recalculate } from "../../services/catalogue-recalculation.js";

/**
 * Stores a page reading: transcript with layout blocks, printed page number, quality (→ Read or
 * FlaggedForRephoto), and the exhibits found on the page (cropped into media storage, linked to
 * facts later by a curator). Results for a superseded version are ignored. Job (AI result).
 */
export const recordPageReading =
  (deps: Deps) =>
  async (input: { actor: Actor; aiTaskId: string }): Promise<{ readable: boolean } | null> => {
    requireSystemOrCurator(input.actor);
    return withAiDispatch(deps, async (ctx) => {
      const r = ctx.repos.content;
      const task = await loadForRecording(ctx, input.aiTaskId);
      if (!task) return null;
      const pv = await r.pageVersions.load(task.subject.pageVersionId as string);
      if (!pv.acceptsResults || pv.pipelineState !== "reading") {
        task.markIgnored();
        await commit(ctx, r.aiTasks, task);
        return null;
      }
      const out = task.output as TaskOutput<"page_reading">;
      const now = deps.clock.now();
      const quality = pv.recordReading({ transcription: { blocks: out.blocks }, printedPageNumber: out.printedPageNumber, quality: out.quality }, provenanceOf(task, now), now);
      await commit(ctx, r.pageVersions, pv);

      const doc = await r.sourceDocuments.load(pv.sourceDocumentId);
      if (!doc.snapshot().hasContent) {
        doc.markHasContent();
        await commit(ctx, r.sourceDocuments, doc);
      }
      if (quality.readable && pv.imageRef) {
        for (const e of out.exhibits) {
          const mediaRef = await deps.media.crop(pv.imageRef, e.region);
          const exhibit = Exhibit.record(deps.ids.next("exhibit"), {
            sourceDocumentId: pv.sourceDocumentId,
            pageVersionId: pv.id,
            region: { pageVersionId: pv.id, ...e.region },
            type: e.type,
            caption: e.caption,
            mediaRef,
          });
          await commit(ctx, r.exhibits, exhibit);
          // R16: an exhibit of an open source gets its public copy after commit.
          if (doc.isOpen) await recalculate(ctx, deps, "exhibit_alternative", exhibit.id);
        }
      }
      await attachToPage(ctx, deps, pv);
      const tree = await r.indexTrees.find(pv.sourceDocumentId);
      if (tree) await placePageVersion(ctx, deps, tree, pv, SYSTEM_REF);
      await recordStepSuccess(ctx, pv.sourceDocumentId);
      task.markRecorded();
      await commit(ctx, r.aiTasks, task);
      return { readable: quality.readable };
    });
  };
