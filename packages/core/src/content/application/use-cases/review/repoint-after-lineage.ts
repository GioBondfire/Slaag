import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import { commit, type Deps } from "../../deps.js";
import { SYSTEM_REF, withAiDispatch } from "../../services/ai-dispatch.js";
import { submitForReview } from "../../services/review-submission.js";

/**
 * On FactsMerged / FactSplit: questions on a replaced fact get a new version pointing at the new
 * fact (after a split: the part now holding the question's anchor, else the first part), submitted
 * for review. Until it is approved the question is not live (its old fact is retired). Event handler.
 */
export const repointQuestionsAfterLineage =
  (deps: Deps) =>
  async (input: { actor: Actor; from: string[]; into: string[] }): Promise<{ repointed: string[] }> => {
    requireSystemOrCurator(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const repointed: string[] = [];
      const seen = new Set<string>();
      for (const old of input.from) {
        for (const q of await r.questions.listByFact(old)) {
          if (seen.has(q.id) || q.item.isRetired) continue;
          seen.add(q.id);
          const retarget = new Map<string, string>();
          for (const f of input.from) {
            let target = input.into.length === 1 ? input.into[0] : undefined;
            if (!target) {
              for (const a of q.currentContent.anchorIds) {
                const anchor = await r.anchors.find(a);
                if (anchor && input.into.includes(anchor.factId)) target = anchor.factId;
              }
              target ??= input.into[0];
            }
            if (target) retarget.set(f, target);
          }
          const n = q.repointFacts(retarget, SYSTEM_REF, deps.clock.now());
          if (n === null) continue;
          const source = await r.sourceDocuments.load(q.sourceDocumentId);
          await submitForReview(
            ctx,
            deps,
            q,
            n,
            { itemKind: "question", sourceDocumentId: q.sourceDocumentId, subject: source.subject, questionType: q.currentContent.type },
            SYSTEM_REF,
            { reviewKind: "question", pageImageRef: null, facts: [] },
            queue,
            { outsideGenerationRun: true },
          );
          await commit(ctx, r.questions, q);
          repointed.push(q.id);
        }
      }
      return { repointed };
    });
  };
