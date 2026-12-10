import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import type { AnchorContent } from "../../../domain/facts/source-anchor.js";
import { type CandidateLink, FactCandidate } from "../../../domain/ingestion/fact-candidate.js";
import { ImportanceProposalPolicy } from "../../../domain/ingestion/importance-proposal-policy.js";
import { commit, type Deps } from "../../deps.js";
import type { TaskOutput } from "../../ports/content-ai.js";
import { loadForRecording, provenanceOf, SYSTEM_REF, withAiDispatch } from "../../services/ai-dispatch.js";
import { recordStepSuccess } from "../../services/pipeline-steps.js";
import { placePageVersion } from "../../services/placement.js";

/**
 * Stores the extracted candidates (core, anchor, proposed links, importance from the textbook
 * signal) and moves the page version to Extracted. A region that continues onto the next page
 * anchors on both page versions. Candidates are placed at once if the index tree is confirmed.
 * Job (AI result).
 */
export const recordExtraction =
  (deps: Deps) =>
  async (input: { actor: Actor; aiTaskId: string }): Promise<{ candidateIds: string[] } | null> => {
    requireSystemOrCurator(input.actor);
    return withAiDispatch(deps, async (ctx) => {
      const r = ctx.repos.content;
      const task = await loadForRecording(ctx, input.aiTaskId);
      if (!task) return null;
      const pv = await r.pageVersions.load(task.subject.pageVersionId as string);
      if (!pv.acceptsResults || pv.pipelineState !== "extracting") {
        task.markIgnored();
        await commit(ctx, r.aiTasks, task);
        return null;
      }
      const out = task.output as TaskOutput<"candidate_extraction">;
      const doc = await r.sourceDocuments.load(pv.sourceDocumentId);
      const upload = await r.uploads.load(pv.uploadId);
      const next = pv.printedPageNumber === null ? undefined : (await r.pageVersions.listNeighbours(pv, 1)).find((n) => n.printedPageNumber === (pv.printedPageNumber ?? 0) + 1);

      const ids = new Map(out.candidates.map((c) => [c.key, deps.ids.next("cand")]));
      const candidateIds: string[] = [];
      for (const c of out.candidates) {
        const continues = c.continuesOnNextPage && next ? c.continuesOnNextPage : null;
        const anchor: AnchorContent = {
          sourceDocumentId: pv.sourceDocumentId,
          pageVersionIds: continues && next ? [pv.id, next.id] : [pv.id],
          pageNumbers: pv.printedPageNumber === null ? [] : continues ? [pv.printedPageNumber, pv.printedPageNumber + 1] : [pv.printedPageNumber],
          editionLabel: pv.editionLabel,
          section: upload.snapshot().section,
          region: { pageVersionId: pv.id, ...c.region, ...(continues && next ? { continuesOn: { pageVersionId: next.id, ...continues } } : {}) },
          verbatim: c.verbatim,
          indexNodeId: null,
          standardRefs: [],
          standardOverride: false,
          positionType: c.positionType,
          importance: ImportanceProposalPolicy.propose(c.signal, c.importance),
        };
        const links: CandidateLink[] = c.links
          .filter((l) => ids.has(l.targetKey))
          .map((l) => ({ type: l.type, target: { kind: "candidate", id: ids.get(l.targetKey) as string }, ...(l.position !== null ? { position: l.position } : {}) }));
        const candidate = FactCandidate.extract(ids.get(c.key) as string, {
          sourceDocumentId: pv.sourceDocumentId,
          pageVersionId: pv.id,
          language: doc.language,
          subject: doc.subject,
          core: { canonicalStatement: c.statement, paraphrases: c.paraphrases, factType: c.factType, keyTerms: c.keyTerms },
          anchor,
          links,
        });
        await commit(ctx, r.factCandidates, candidate);
        candidateIds.push(candidate.id);
      }
      pv.recordExtraction(candidateIds, provenanceOf(task, deps.clock.now()), deps.clock.now());
      await commit(ctx, r.pageVersions, pv);
      const tree = await r.indexTrees.find(pv.sourceDocumentId);
      if (tree) await placePageVersion(ctx, deps, tree, pv, SYSTEM_REF);
      await recordStepSuccess(ctx, pv.sourceDocumentId);
      task.markRecorded();
      await commit(ctx, r.aiTasks, task);
      return { candidateIds };
    });
  };
