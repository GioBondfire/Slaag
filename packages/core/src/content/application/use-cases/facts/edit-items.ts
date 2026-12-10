import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import type { FactCore } from "../../../domain/facts/fact-core.js";
import type { FactLink } from "../../../domain/facts/fact-link-set.js";
import type { AnchorContent } from "../../../domain/facts/source-anchor.js";
import { commit, type Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { submitForReview } from "../../services/review-submission.js";
import { sourceOf } from "../../services/versioned-items.js";

/**
 * Edits a live fact's core: a new version is proposed and submitted for review (the live version
 * stays live until it is approved). Curator.
 */
export const editFactCore =
  (deps: Deps) =>
  async (input: { actor: Actor; factId: string; core: FactCore; feedback?: string }): Promise<{ version: number }> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const fact = await ctx.repos.content.facts.load(input.factId);
      const n = fact.propose(input.core, by, deps.clock.now(), input.feedback ? { feedback: input.feedback } : {});
      const src = await sourceOf(ctx, "fact_core", fact);
      await submitForReview(ctx, deps, fact, n, { itemKind: "fact_core", sourceDocumentId: src, subject: fact.subject }, by, { reviewKind: "fact_core", pageImageRef: null, facts: [] }, queue);
      await commit(ctx, ctx.repos.content.facts, fact);
      return { version: n };
    });
  };

/** Edits an anchor (region, verbatim, importance, standard override…): new version for review. Curator. */
export const editAnchor =
  (deps: Deps) =>
  async (input: { actor: Actor; anchorId: string; change: Partial<AnchorContent> }): Promise<{ version: number }> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const anchor = await r.anchors.load(input.anchorId);
      const content = { ...anchor.currentContent, ...input.change, sourceDocumentId: anchor.sourceDocumentId };
      const n = anchor.propose(content, by, deps.clock.now());
      const fact = await r.facts.load(anchor.factId);
      const pv = await r.pageVersions.find(content.pageVersionIds[0] ?? "");
      await submitForReview(
        ctx,
        deps,
        anchor,
        n,
        { itemKind: "anchor", sourceDocumentId: anchor.sourceDocumentId, subject: fact.subject },
        by,
        { reviewKind: "anchor", pageImageRef: pv?.imageRef ?? null, facts: fact.core ? [{ factId: fact.id, statement: fact.core.canonicalStatement }] : [] },
        queue,
      );
      await commit(ctx, r.anchors, anchor);
      return { version: n };
    });
  };

/** Edits a fact's outgoing links: new link-set version for review. Curator. */
export const editLinks =
  (deps: Deps) =>
  async (input: { actor: Actor; factId: string; links: FactLink[] }): Promise<{ version: number }> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const set = await r.linkSets.load(input.factId);
      const fact = await r.facts.load(input.factId);
      const n = set.propose(input.links, by, deps.clock.now());
      const src = await sourceOf(ctx, "link_set", set);
      await submitForReview(ctx, deps, set, n, { itemKind: "link_set", sourceDocumentId: src, subject: fact.subject }, by, { reviewKind: "link_set", pageImageRef: null, facts: [] }, queue);
      await commit(ctx, r.linkSets, set);
      return { version: n };
    });
  };
