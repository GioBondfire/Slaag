import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import type { EditImpact } from "../../../domain/review/edit-impact.js";
import type { ItemKind } from "../../../domain/review/versioned-item.js";
import { commit, type Deps } from "../../deps.js";
import { recalculate } from "../../services/catalogue-recalculation.js";
import { loadVersioned } from "../../services/versioned-items.js";
import { Question } from "../../../domain/questions/question.js";
import { closeReportsFixedByNewVersion } from "../../services/problem-reports.js";

/**
 * A curator's verdict on a version waiting in the curator queue (Gate 1 for fact cores, anchors,
 * links and exhibit alternatives; Gate 2 for questions): approve (optionally with edits and their
 * edit impact) or reject with a reason. Approval supersedes the live version and updates the live
 * catalogue. Curator.
 */
export const reviewItemVersion =
  (deps: Deps) =>
  async (input: {
    actor: Actor;
    itemKind: ItemKind;
    itemId: string;
    version: number;
    decision: { verdict: "approve"; edits?: unknown; editImpact?: EditImpact } | { verdict: "reject"; reason: string };
  }): Promise<void> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    await deps.uow.run(async (ctx) => {
      const { item, repo } = await loadVersioned(ctx, input.itemKind, input.itemId);
      const d = input.decision;
      if (d.verdict === "approve") {
        item.approve(input.version, by, deps.clock.now(), {
          approval: "curator",
          ...(d.edits !== undefined ? { edits: d.edits } : {}),
          ...(d.editImpact ? { editImpact: d.editImpact } : {}),
        });
        if (item instanceof Question) await closeReportsFixedByNewVersion(ctx, item, by, deps.clock.now());
      } else {
        item.reject(input.version, by, deps.clock.now(), d.reason);
      }
      await commit(ctx, repo, item);
      if (d.verdict === "approve") await recalculate(ctx, deps, input.itemKind, input.itemId);
    });
  };

/** Retires an item (question, anchor, link set, exhibit alternative). Curator. */
export const retireItem =
  (deps: Deps) =>
  async (input: { actor: Actor; itemKind: ItemKind; itemId: string; reason: string }): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const { item, repo } = await loadVersioned(ctx, input.itemKind, input.itemId);
      item.retire(actorRef(input.actor), deps.clock.now(), input.reason);
      await commit(ctx, repo, item);
      await recalculate(ctx, deps, input.itemKind, input.itemId);
    });
  };
