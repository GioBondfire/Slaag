import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import type { MicroUsd } from "../../../../shared/kernel/money.js";
import type { AiTaskKind } from "../../../domain/ingestion/ai-routing-table.js";
import { commit, type Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { proposeMatches, submitExtraction, submitReading } from "../../services/pipeline-steps.js";

const KIND_OF = { read: "page_reading", extract: "candidate_extraction", match: "match_judgement" } as const;

/**
 * Manual retry of failed page versions (AC-C6). Without `confirm`, returns the estimated cost so
 * the curator sees it before confirming; with it, resubmits each failed step. Curator.
 */
export const retryFailedStep =
  (deps: Deps) =>
  async (input: { actor: Actor; pageVersionIds: string[]; confirm: boolean }): Promise<{ estimatedCostMicroUsd: MicroUsd; retried: string[] }> => {
    requireCurator(input.actor);
    const failed = await deps.uow.run(async (ctx) => {
      const out = [];
      for (const id of input.pageVersionIds) {
        const pv = await ctx.repos.content.pageVersions.load(id);
        invariant(pv.pipelineState === "failed" && pv.failure, "error.page_version.not_failed", { pageVersionId: id });
        out.push({ id, step: pv.failure.step });
      }
      return out;
    });
    const counts = new Map<AiTaskKind, number>();
    for (const f of failed) if (f.step !== "render") counts.set(KIND_OF[f.step], (counts.get(KIND_OF[f.step]) ?? 0) + 1);
    let estimate = 0;
    for (const [kind, n] of counts) estimate += await deps.ai.estimateCost(kind, n, "real_time");
    if (!input.confirm) return { estimatedCostMicroUsd: estimate, retried: [] };

    return withAiDispatch(deps, async (ctx, queue) => {
      const retried: string[] = [];
      for (const f of failed) {
        const pv = await ctx.repos.content.pageVersions.load(f.id);
        if (pv.pipelineState !== "failed") continue;
        const step = pv.prepareRetry();
        await commit(ctx, ctx.repos.content.pageVersions, pv);
        if (step === "read") await submitReading(ctx, deps, pv, queue);
        if (step === "extract") await submitExtraction(ctx, deps, pv, queue);
        if (step === "match") await proposeMatches(ctx, deps, pv, queue);
        retried.push(pv.id);
      }
      return { estimatedCostMicroUsd: estimate, retried };
    });
  };
