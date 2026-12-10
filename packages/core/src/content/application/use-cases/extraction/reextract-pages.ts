import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import type { MicroUsd } from "../../../../shared/kernel/money.js";
import { commit, type Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { submitExtraction } from "../../services/pipeline-steps.js";

/**
 * Re-runs extraction on read pages (e.g. after a prompt improvement) through the same reconciliation
 * path, so existing facts are matched, not duplicated. Unresolved candidates from the earlier run
 * are rejected as superseded. Shows the estimated cost first (confirm = false). Curator.
 */
export const reextractPages =
  (deps: Deps) =>
  async (input: { actor: Actor; pageVersionIds: string[]; confirm: boolean }): Promise<{ estimatedCostMicroUsd: MicroUsd; submitted: string[] }> => {
    requireCurator(input.actor);
    const estimate = await deps.ai.estimateCost("candidate_extraction", input.pageVersionIds.length, "batch");
    if (!input.confirm) return { estimatedCostMicroUsd: estimate, submitted: [] };
    const by = actorRef(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const submitted: string[] = [];
      for (const id of input.pageVersionIds) {
        const pv = await r.pageVersions.load(id);
        if (!pv.acceptsResults) continue;
        for (const c of await r.factCandidates.listByPageVersion(pv.id)) {
          if (c.isResolved) continue;
          c.resolve("rejected", by, deps.clock.now(), { reason: "superseded_by_reextraction" });
          await commit(ctx, r.factCandidates, c);
        }
        pv.restartExtraction();
        await commit(ctx, r.pageVersions, pv);
        if (await submitExtraction(ctx, deps, pv, queue)) submitted.push(pv.id);
      }
      return { estimatedCostMicroUsd: estimate, submitted };
    });
  };
