import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { ReviewerMode, type ReviewerModeScope, type ReviewerModeValue, reviewerModeId } from "../../../domain/review/reviewer-mode.js";
import { SpotCheckTally } from "../../../domain/review/spot-check.js";
import type { ItemKind } from "../../../domain/review/versioned-item.js";
import { commit, type Deps } from "../../deps.js";
import { recalculate } from "../../services/catalogue-recalculation.js";
import { loadVersioned } from "../../services/versioned-items.js";

/** Sets the reviewer mode for a textbook or a subject (AI review / curator review). Curator. */
export const setReviewerMode =
  (deps: Deps) =>
  async (input: { actor: Actor; scope: ReviewerModeScope; mode: ReviewerModeValue }): Promise<void> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content.reviewerModes;
      const existing = await r.find(reviewerModeId(input.scope));
      if (existing) existing.change(input.mode, by, deps.clock.now());
      await commit(ctx, r, existing ?? ReviewerMode.set(input.scope, input.mode, by, deps.clock.now()));
    });
  };

/**
 * Records a spot-check verdict on an auto-approved item. A fail retires nothing by itself: the
 * curator's correction goes through as a new version; the failing version is moved back to the
 * curator queue as a draft for correction (v1: the item is held for review). The tally may pause
 * auto-approval for the source and kind. Curator.
 */
export const recordSpotCheck =
  (deps: Deps) =>
  async (input: { actor: Actor; spotCheckId: string; verdict: "pass" | "fail"; errorType?: string }): Promise<{ autoApprovalPaused: boolean }> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const check = await r.spotChecks.load(input.spotCheckId);
      check.recordResult(input.verdict, by, deps.clock.now(), input.errorType);
      await commit(ctx, r.spotChecks, check);
      const tallyId = SpotCheckTally.tallyId(check.sourceDocumentId, check.itemKind);
      const tally = (await r.spotCheckTallies.find(tallyId)) ?? SpotCheckTally.start(check.sourceDocumentId, check.itemKind);
      tally.record(input.verdict, deps.clock.now());
      await commit(ctx, r.spotCheckTallies, tally);
      if (input.verdict === "fail") {
        const { item, repo } = await loadVersioned(ctx, check.itemKind, check.itemId);
        if (item.item.liveVersion?.number === check.version) {
          item.hold("material_edit_awaiting_review", by, deps.clock.now(), `spot_check:${check.id}`);
          await commit(ctx, repo, item);
          await recalculate(ctx, deps, check.itemKind, check.itemId);
        }
      }
      return { autoApprovalPaused: tally.paused };
    });
  };

/** Pauses or resumes auto-approval for a source and item kind by hand. Curator. */
export const setAutoApproval =
  (deps: Deps) =>
  async (input: { actor: Actor; sourceDocumentId: string; itemKind: ItemKind; paused: boolean }): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content.spotCheckTallies;
      const tally = (await r.find(SpotCheckTally.tallyId(input.sourceDocumentId, input.itemKind))) ?? SpotCheckTally.start(input.sourceDocumentId, input.itemKind);
      if (input.paused) tally.pauseByHand(deps.clock.now());
      else tally.resume(deps.clock.now());
      await commit(ctx, r, tally);
    });
  };

/** Releases a hold on an item once a curator has looked at it. Curator. */
export const releaseHold =
  (deps: Deps) =>
  async (input: { actor: Actor; itemKind: ItemKind; itemId: string; reason: "problem_reports" | "material_edit_awaiting_review" }): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const { item, repo } = await loadVersioned(ctx, input.itemKind, input.itemId);
      invariant(item.item.holds.some((h) => h.reason === input.reason), "error.hold.not_held", { reason: input.reason });
      item.release(input.reason, actorRef(input.actor), deps.clock.now());
      await commit(ctx, repo, item);
      await recalculate(ctx, deps, input.itemKind, input.itemId);
    });
  };
