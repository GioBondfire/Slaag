import type { ActorRef } from "../../../shared/kernel/actor.js";
import type { AiTask } from "../../domain/ai-work/ai-task.js";
import type { EditImpact } from "../../domain/review/edit-impact.js";
import { type Ctx, commit, type Deps } from "../deps.js";
import { recalculate } from "./catalogue-recalculation.js";
import { submitForReview } from "./review-submission.js";

/**
 * Inside MergeFacts / SplitFact (R6): every question on a replaced fact gets a new version pointing
 * at the new fact. After a split, a question follows the anchors it was written from; when they land
 * on several parts, or on none, the mapping is unclear and the change is material whatever the
 * curator chose. Minor: approved at once (stays live). Material: Gate 2, question held.
 * The live catalogue is recalculated for each question in the same transaction (R4).
 */
export async function repointQuestionsAfterLineage(
  ctx: Ctx,
  deps: Deps,
  input: { from: string[]; into: string[]; impact: EditImpact; by: ActorRef; cause: string },
  queue: (t: AiTask) => void,
): Promise<string[]> {
  const r = ctx.repos.content;
  const repointed: string[] = [];
  const seen = new Set<string>();
  for (const old of input.from) {
    for (const q of await r.questions.listByFact(old)) {
      if (seen.has(q.id) || q.item.isRetired) continue;
      seen.add(q.id);
      let impact = input.impact;
      let target: string | undefined = input.into.length === 1 ? input.into[0] : undefined;
      if (!target) {
        const landed = new Set<string>();
        for (const a of q.currentContent.anchorIds) {
          const anchor = await r.anchors.find(a);
          if (anchor && input.into.includes(anchor.factId)) landed.add(anchor.factId);
        }
        if (landed.size !== 1) impact = "material";
        target = [...landed][0] ?? input.into[0];
      }
      if (!target) continue;
      const retarget = new Map(input.from.map((f) => [f, target] as [string, string]));
      const res = q.followLineage(retarget, impact, input.by, deps.clock.now(), input.cause);
      if (!res) continue;
      if (res.outcome === "held_for_review") {
        const source = await r.sourceDocuments.load(q.sourceDocumentId);
        await submitForReview(
          ctx,
          deps,
          q,
          res.version,
          { itemKind: "question", sourceDocumentId: q.sourceDocumentId, subject: source.subject, questionType: q.currentContent.type },
          input.by,
          { reviewKind: "question", pageImageRef: null, facts: [] },
          queue,
          { outsideGenerationRun: true },
        );
      }
      await commit(ctx, r.questions, q);
      await recalculate(ctx, deps, "question", q.id);
      repointed.push(q.id);
    }
  }
  return repointed;
}
