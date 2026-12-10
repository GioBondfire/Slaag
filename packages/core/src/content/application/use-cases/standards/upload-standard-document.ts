import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import { SourceDocument } from "../../../domain/sources/source-document.js";
import { commit, type Deps } from "../../deps.js";
import { queueAiTask, withAiDispatch } from "../../services/ai-dispatch.js";

export interface UploadStandardDocumentInput {
  actor: Actor;
  standardId: string;
  title: string;
  subject: string;
  language: string;
  grade: number | null;
  sourceFileId: string;
  revision: string;
}

/**
 * Registers a standard document (e.g. one phase × subject × language of CAPS) as a source and
 * submits a StandardExtraction task. Standard PDFs are born-digital, so v1 sends the PDF straight to
 * extraction instead of rendering and reading pages first (CONTENT-IMPLEMENTATION.md). Curator.
 */
export const uploadStandardDocument =
  (deps: Deps) =>
  async (input: UploadStandardDocumentInput): Promise<{ sourceDocumentId: string; aiTaskId: string }> => {
    requireCurator(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const standard = await r.standards.load(input.standardId);
      const doc = SourceDocument.register(deps.ids.next("src"), {
        type: "standard_document",
        title: input.title,
        seriesId: null,
        grade: input.grade,
        subject: input.subject,
        language: input.language,
        openness: standard.snapshot().openness,
        standardId: standard.id,
      });
      await commit(ctx, r.sourceDocuments, doc);
      const existingNodes = (await r.standardNodes.listByStandard(standard.id)).map((n) => ({
        nodeId: n.id,
        level: n.level,
        title: n.text(input.language)?.title ?? Object.values(n.snapshot().texts)[0]?.title ?? "",
      }));
      const task = await queueAiTask(ctx, deps, {
        kind: "standard_extraction",
        subject: { sourceDocumentId: doc.id, standardId: standard.id },
        subjectKey: doc.id,
        attempt: 1,
        input: {
          sourceDocumentId: doc.id,
          file: { sourceFileId: input.sourceFileId, revision: input.revision },
          standardId: standard.id,
          language: input.language,
          levelNames: standard.snapshot().levelNames,
          existingNodes,
        },
        urgency: "batch",
      });
      queue(task);
      return { sourceDocumentId: doc.id, aiTaskId: task.id };
    });
  };
