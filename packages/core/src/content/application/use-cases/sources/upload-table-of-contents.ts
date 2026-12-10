import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { commit, type Deps } from "../../deps.js";
import { queueAiTask, withAiDispatch } from "../../services/ai-dispatch.js";

export interface UploadTableOfContentsInput {
  actor: Actor;
  sourceDocumentId: string;
  sourceFileId: string;
  revision: string;
}

/** Registers the table-of-contents PDF and submits an IndexProposal task (AC-C2). Curator. */
export const uploadTableOfContents =
  (deps: Deps) =>
  async (input: UploadTableOfContentsInput): Promise<{ aiTaskId: string }> => {
    requireCurator(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const doc = await ctx.repos.content.sourceDocuments.load(input.sourceDocumentId);
      invariant(doc.type === "textbook", "error.source.toc_only_for_textbooks");
      doc.setTableOfContents(input.sourceFileId, input.revision);
      await commit(ctx, ctx.repos.content.sourceDocuments, doc);
      const standardNodes = [];
      for (const n of doc.standardId ? await ctx.repos.content.standardNodes.listByStandard(doc.standardId) : []) {
        const t = n.text(doc.language);
        if (t) standardNodes.push({ standardId: n.standardId, nodeId: n.id, title: t.title });
      }
      const task = await queueAiTask(ctx, deps, {
        kind: "index_proposal",
        subject: { sourceDocumentId: doc.id },
        subjectKey: `${doc.id}:${input.sourceFileId}:${input.revision}`,
        attempt: 1,
        input: { sourceDocumentId: doc.id, tableOfContents: { sourceFileId: input.sourceFileId, revision: input.revision }, language: doc.language, standardNodes },
        urgency: "real_time",
      });
      queue(task);
      return { aiTaskId: task.id };
    });
  };
