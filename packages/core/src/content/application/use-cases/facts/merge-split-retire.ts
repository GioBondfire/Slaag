import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { Fact } from "../../../domain/facts/fact.js";
import type { FactCore } from "../../../domain/facts/fact-core.js";
import { type FactLink, FactLinkSet } from "../../../domain/facts/fact-link-set.js";
import { LineageRules } from "../../../domain/facts/lineage-rules.js";
import type { EditImpact } from "../../../domain/review/edit-impact.js";
import { type Ctx, commit, type Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { recalculate } from "../../services/catalogue-recalculation.js";
import { repointQuestionsAfterLineage } from "../../services/lineage-questions.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";

/** Re-points other facts' links from retired facts to their replacement (derived versions). */
async function repointIncomingLinks(ctx: Ctx, deps: Deps, retarget: Map<string, string>, skip: Set<string>, by: ReturnType<typeof actorRef>): Promise<void> {
  const r = ctx.repos.content;
  const seen = new Set<string>();
  for (const old of retarget.keys()) {
    for (const set of await r.linkSets.listPointingAt([old])) {
      if (skip.has(set.factId) || seen.has(set.factId)) continue;
      seen.add(set.factId);
      set.repointDerived(LineageRules.repointLinks(set.factId, set.item.openDraft?.content ?? set.liveLinks, retarget), by, deps.clock.now());
      await commit(ctx, r.linkSets, set);
    }
  }
}

/**
 * Merges facts (AC-C16): a new fact with the given core takes every anchor and link of the merged
 * facts; incoming links are re-pointed; the merged facts are retired with mergedInto lineage.
 * Questions are re-pointed in the same transaction (R6). Curator.
 */
export const mergeFacts =
  (deps: Deps) =>
  async (input: { actor: Actor; factIds: string[]; core: FactCore; editImpact: EditImpact }): Promise<{ factId: string }> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const now = deps.clock.now();
      const from = await inSequence(input.factIds, (id) => r.facts.load(id));
      const id = deps.ids.next("fact");
      const merged = Fact.fromMerge(id, input.core, from, by, now, input.editImpact);
      const sets = await inSequence(from, async (f) => (await r.linkSets.find(f.id))?.liveLinks ?? []);
      await commit(ctx, r.facts, merged);
      await commit(ctx, r.linkSets, FactLinkSet.createApproved(id, LineageRules.mergedLinks(input.factIds, sets), by, now, "derived"));
      for (const f of from) {
        for (const a of await r.anchors.listByFact(f.id)) {
          a.moveToFact(id);
          await commit(ctx, r.anchors, a);
        }
        f.retireMergedInto(id, by, now);
        await commit(ctx, r.facts, f);
      }
      await repointIncomingLinks(ctx, deps, new Map(input.factIds.map((f) => [f, id])), new Set([id]), by);
      await repointQuestionsAfterLineage(ctx, deps, { from: input.factIds, into: [id], impact: input.editImpact, by, cause: `merge:${id}` }, queue);
      await ctx.events.publish([Fact.mergedEvent(input.factIds, id, input.editImpact, now)]);
      for (const f of [...input.factIds, id]) await recalculate(ctx, deps, "fact", f);
      return { factId: id };
    });
  };

/**
 * Splits a fact (AC-C16): each part gets a core, the anchors and the outgoing links the curator
 * assigns to it. Incoming links go to the first part (CONTENT-IMPLEMENTATION.md). The old fact is
 * retired with splitInto lineage; questions are re-pointed in the same transaction (R6). Curator.
 */
export const splitFact =
  (deps: Deps) =>
  async (input: { actor: Actor; factId: string; parts: { core: FactCore; anchorIds: string[]; links: FactLink[] }[]; editImpact: EditImpact }): Promise<{ factIds: string[] }> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const now = deps.clock.now();
      const old = await r.facts.load(input.factId);
      const anchors = await r.anchors.listByFact(old.id);
      const oldLinks = (await r.linkSets.find(old.id))?.liveLinks ?? [];
      LineageRules.assertSplitAssignment(
        anchors.filter((a) => !a.item.isRetired).map((a) => a.id),
        oldLinks,
        input.parts,
      );
      const ids: string[] = [];
      for (const part of input.parts) {
        const id = deps.ids.next("fact");
        ids.push(id);
        await commit(ctx, r.facts, Fact.fromSplit(id, part.core, old, by, now, input.editImpact));
        await commit(ctx, r.linkSets, FactLinkSet.createApproved(id, part.links.filter((l) => l.targetFactId !== old.id), by, now, "derived"));
        for (const anchorId of part.anchorIds) {
          const a = anchors.find((x) => x.id === anchorId);
          invariant(a, "error.split.anchor_not_on_fact", { anchorId });
          a.moveToFact(id);
          await commit(ctx, r.anchors, a);
        }
      }
      old.retireSplitInto(ids, by, now);
      await commit(ctx, r.facts, old);
      await repointIncomingLinks(ctx, deps, new Map([[old.id, ids[0] as string]]), new Set(ids), by);
      await repointQuestionsAfterLineage(ctx, deps, { from: [old.id], into: ids, impact: input.editImpact, by, cause: `split:${old.id}` }, queue);
      await ctx.events.publish([Fact.splitEvent(old.id, ids, input.editImpact, now)]);
      for (const f of [old.id, ...ids]) await recalculate(ctx, deps, "fact", f);
      return { factIds: ids };
    });
  };

/** Retires a fact (no replacement): it and its questions leave the live catalogue. Curator. */
export const retireFact =
  (deps: Deps) =>
  async (input: { actor: Actor; factId: string; reason: string }): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const fact = await ctx.repos.content.facts.load(input.factId);
      fact.retire(actorRef(input.actor), deps.clock.now(), input.reason);
      await commit(ctx, ctx.repos.content.facts, fact);
      await recalculate(ctx, deps, "fact", fact.id);
    });
  };
