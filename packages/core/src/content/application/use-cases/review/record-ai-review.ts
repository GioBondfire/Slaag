import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import { ReviewPolicies } from "../../../domain/review/review-policies.js";
import type { ItemKind } from "../../../domain/review/versioned-item.js";
import { contentEvent } from "../../../domain/events.js";
import { commit, type Deps } from "../../deps.js";
import type { TaskOutput } from "../../ports/content-ai.js";
import { SYSTEM_REF, withAiDispatch } from "../../services/ai-dispatch.js";
import { acceptCandidateMatch, approveCandidateAsNewFact } from "../../services/candidate-resolution.js";
import { recalculate } from "../../services/catalogue-recalculation.js";
import { autoApprovalPaused } from "../../services/review-routing.js";
import { loadVersioned, maybeDrawSpotCheck } from "../../services/versioned-items.js";
import { Question } from "../../../domain/questions/question.js";
import { closeReportsFixedByNewVersion } from "../../services/problem-reports.js";

/**
 * The independent AI check's verdict (AI-review mode). Confident (and auto-approval not paused):
 * the item is approved as "ai_review" — for a candidate, its proposal is applied — and may be drawn
 * for a spot check. Doubtful: it goes to the curator queue with the doubts. A verdict for a version
 * that is no longer open is ignored. A failed check sends the item to the curator queue.
 * Job (AI result).
 */
export const recordAiReview =
  (deps: Deps) =>
  async (input: { actor: Actor; aiTaskId: string }): Promise<"approved" | "queued_for_curator" | "ignored"> => {
    requireSystemOrCurator(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const task = await r.aiTasks.load(input.aiTaskId);
      if (task.status !== "done" && task.status !== "failed") return "ignored";
      const out: TaskOutput<"ai_review"> =
        task.status === "done" ? (task.output as TaskOutput<"ai_review">) : { verdict: "doubtful", reasons: [`ai_review_failed: ${task.failure?.reason ?? "unknown"}`] };
      const kind = task.subject.reviewKind as "fact_candidate" | ItemKind;
      const itemId = task.subject.itemId as string;
      const version = Number(task.subject.version);
      const sourceDocumentId = task.subject.sourceDocumentId || null;
      const finish = async (result: "approved" | "queued_for_curator" | "ignored") => {
        if (result === "ignored") task.markIgnored();
        else task.markRecorded();
        await commit(ctx, r.aiTasks, task);
        if (result !== "ignored") {
          await ctx.events.publish([contentEvent("AiReviewCompleted", deps.clock.now(), { itemKind: kind === "fact_candidate" ? "fact_core" : kind, itemId, version, verdict: out.verdict, reasons: out.reasons })]);
        }
        return result;
      };

      if (kind === "fact_candidate") {
        const c = await r.factCandidates.load(itemId);
        if (c.isResolved || c.review !== "ai_review") return finish("ignored");
        const decision = ReviewPolicies.afterAiVerdict(out.verdict, await autoApprovalPaused(ctx, c.sourceDocumentId, "fact_core"));
        if (decision === "curator_queue") {
          c.routeTo("curator_queue", out.reasons);
          await commit(ctx, r.factCandidates, c);
          return finish("queued_for_curator");
        }
        const res =
          !c.proposal || c.proposal.kind === "new_fact"
            ? await approveCandidateAsNewFact(ctx, deps, c, SYSTEM_REF, "ai_review")
            : await acceptCandidateMatch(ctx, deps, c, SYSTEM_REF, "ai_review", queue);
        await maybeDrawSpotCheck(ctx, deps, { itemKind: "fact_core", itemId: res.factId, version: 1, sourceDocumentId: c.sourceDocumentId });
        await recalculate(ctx, deps, "fact", res.factId);
        return finish("approved");
      }

      const { item, repo } = await loadVersioned(ctx, kind, itemId);
      const v = item.item.versions.find((x) => x.number === version);
      if (!v || v.state !== "in_review" || v.queue !== "ai_review") return finish("ignored");
      const decision = ReviewPolicies.afterAiVerdict(out.verdict, await autoApprovalPaused(ctx, sourceDocumentId, kind));
      if (decision === "curator_queue") {
        item.requeue(version, "curator_queue", SYSTEM_REF, deps.clock.now(), out.reasons);
        await commit(ctx, repo, item);
        return finish("queued_for_curator");
      }
      item.approve(version, SYSTEM_REF, deps.clock.now(), { approval: "ai_review" });
      if (item instanceof Question) await closeReportsFixedByNewVersion(ctx, item, SYSTEM_REF, deps.clock.now());
      await commit(ctx, repo, item);
      const questionType = kind === "question" ? (item.item.version(version).content as { type: never }).type : undefined;
      await maybeDrawSpotCheck(ctx, deps, { itemKind: kind, itemId, version, sourceDocumentId, ...(questionType ? { questionType } : {}) });
      await recalculate(ctx, deps, kind, itemId);
      return finish("approved");
    });
  };
