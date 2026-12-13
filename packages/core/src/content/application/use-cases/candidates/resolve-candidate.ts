import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { SourceAnchor } from "../../../domain/facts/source-anchor.js";
import type { AnchorContent } from "../../../domain/facts/source-anchor.js";
import type { FactCore } from "../../../domain/facts/fact-core.js";
import { commit, type Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { acceptCandidateMatch, approveCandidateAsNewFact, markPageResolvedIfDone, rejectCandidate } from "../../services/candidate-resolution.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";

/** Gate 1: approve a candidate as a new fact, optionally with edits made while deciding. Curator. */
export const approveCandidateAsNewFactUseCase =
  (deps: Deps) =>
  async (input: { actor: Actor; candidateId: string; edits?: { core?: FactCore; anchor?: Partial<AnchorContent> } }): Promise<{ factId: string; anchorId: string }> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    return deps.uow.run(async (ctx) => {
      const c = await ctx.repos.content.factCandidates.load(input.candidateId);
      if (input.edits) c.edit(input.edits, by, deps.clock.now());
      return approveCandidateAsNewFact(ctx, deps, c, by, "curator");
    });
  };

/** Gate 1: accept the proposed match (re-anchor or additional anchor). Curator. */
export const acceptCandidateMatchUseCase =
  (deps: Deps) =>
  async (input: { actor: Actor; candidateId: string }): Promise<{ factId: string; anchorId: string }> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const c = await ctx.repos.content.factCandidates.load(input.candidateId);
      return acceptCandidateMatch(ctx, deps, c, by, "curator", queue);
    });
  };

/** Gate 1: reject a candidate with a reason. Curator. */
export const rejectCandidateUseCase =
  (deps: Deps) =>
  async (input: { actor: Actor; candidateId: string; reason: string }): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const c = await ctx.repos.content.factCandidates.load(input.candidateId);
      await rejectCandidate(ctx, deps, c, actorRef(input.actor), input.reason);
    });
  };

/** Edits a candidate before deciding (statement, paraphrases, anchor, importance, links). Curator. */
export const editCandidate =
  (deps: Deps) =>
  async (input: { actor: Actor; candidateId: string; core?: FactCore; anchor?: Partial<AnchorContent> }): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const c = await ctx.repos.content.factCandidates.load(input.candidateId);
      c.edit({ ...(input.core ? { core: input.core } : {}), ...(input.anchor ? { anchor: input.anchor } : {}) }, actorRef(input.actor), deps.clock.now());
      await commit(ctx, ctx.repos.content.factCandidates, c);
    });
  };

/**
 * Combines several candidates (e.g. one fact split across two boxes) into one new fact: the first
 * candidate, with the combined core, becomes the fact; the others become additional anchors and
 * are resolved as combined into it. Curator.
 */
export const combineCandidates =
  (deps: Deps) =>
  async (input: { actor: Actor; candidateIds: string[]; core: FactCore }): Promise<{ factId: string; anchorIds: string[] }> => {
    requireCurator(input.actor);
    invariant(input.candidateIds.length >= 2, "error.candidate.combine_needs_two");
    const by = actorRef(input.actor);
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const [firstId, ...restIds] = input.candidateIds as [string, ...string[]];
      const first = await r.factCandidates.load(firstId);
      const rest = await inSequence(restIds, (id) => r.factCandidates.load(id));
      for (const c of rest) invariant(c.language === first.language && !c.isResolved, "error.candidate.combine_mismatch", { candidateId: c.id });
      first.edit({ core: input.core }, by, deps.clock.now());
      const { factId, anchorId } = await approveCandidateAsNewFact(ctx, deps, first, by, "curator");
      const anchorIds = [anchorId];
      for (const c of rest) {
        const id = deps.ids.next("anchor");
        await commit(ctx, r.anchors, SourceAnchor.createApproved(id, factId, c.anchor, by, deps.clock.now(), "curator"));
        c.resolve("combined", by, deps.clock.now(), { factId, anchorId: id, combinedInto: first.id });
        await commit(ctx, r.factCandidates, c);
        await markPageResolvedIfDone(ctx, c.pageVersionId);
        anchorIds.push(id);
      }
      return { factId, anchorIds };
    });
  };
