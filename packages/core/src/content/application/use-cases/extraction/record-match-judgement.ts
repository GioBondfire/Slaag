import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import type { ReconciliationProposal } from "../../../domain/ingestion/reconciliation-proposal.js";
import { commit, type Deps } from "../../deps.js";
import type { TaskOutput } from "../../ports/content-ai.js";
import { loadForRecording, provenanceOf, withAiDispatch } from "../../services/ai-dispatch.js";
import { recordStepSuccess } from "../../services/pipeline-steps.js";
import { routeCandidateToGate1 } from "../../services/review-routing.js";

/**
 * Stores each candidate's reconciliation proposal (new / same / same with a core change) and
 * routes it to Gate 1: the independent AI check or the curator queue, by reviewer mode. The page
 * version moves to InReview. A judgement naming a fact or anchor outside the shortlist is treated
 * as "new". Job (AI result).
 */
export const recordMatchJudgement =
  (deps: Deps) =>
  async (input: { actor: Actor; aiTaskId: string }): Promise<{ recorded: number } | null> => {
    requireSystemOrCurator(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const task = await loadForRecording(ctx, input.aiTaskId);
      if (!task) return null;
      const pv = await r.pageVersions.load(task.subject.pageVersionId as string);
      if (!pv.acceptsResults || pv.pipelineState !== "extracted") {
        task.markIgnored();
        await commit(ctx, r.aiTasks, task);
        return null;
      }
      const out = task.output as TaskOutput<"match_judgement">;
      const sent = new Map((task.input as { candidates: { candidateId: string; shortlist: { factId: string; anchorId?: string }[] }[] }).candidates.map((c) => [c.candidateId, c.shortlist]));
      let recorded = 0;
      for (const candidate of await r.factCandidates.listByPageVersion(pv.id)) {
        if (candidate.isResolved) continue;
        const j = out.judgements.find((x) => x.candidateId === candidate.id);
        const shortlist = sent.get(candidate.id) ?? [];
        const hit = j?.factId ? shortlist.find((e) => e.factId === j.factId) : undefined;
        const coreChange = j?.coreChange
          ? { canonicalStatement: j.coreChange.statement, paraphrases: j.coreChange.paraphrases, factType: candidate.core.factType, keyTerms: j.coreChange.keyTerms }
          : undefined;
        let proposal: ReconciliationProposal = { kind: "new_fact", reasoning: j?.reasoning ?? "no_judgement" };
        if (j && j.verdict !== "new" && hit) {
          const extra = j.verdict === "same_with_core_change" && coreChange ? { coreChange } : {};
          const anchorId = j.anchorId && shortlist.some((e) => e.anchorId === j.anchorId) ? j.anchorId : hit.anchorId;
          proposal = anchorId
            ? { kind: "reanchor", anchorId, factId: hit.factId, reasoning: j.reasoning, ...extra }
            : { kind: "additional_anchor", factId: hit.factId, reasoning: j.reasoning, ...extra };
        }
        await routeCandidateToGate1(ctx, deps, candidate, proposal, pv.imageRef, queue);
        recorded++;
      }
      pv.recordReconciliation(provenanceOf(task, deps.clock.now()), deps.clock.now());
      await commit(ctx, r.pageVersions, pv);
      await recordStepSuccess(ctx, pv.sourceDocumentId);
      task.markRecorded();
      await commit(ctx, r.aiTasks, task);
      return { recorded };
    });
  };
