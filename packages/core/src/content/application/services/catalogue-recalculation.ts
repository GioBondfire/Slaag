import { LivenessRules } from "../../domain/catalogue/liveness-rules.js";
import type { ItemKind } from "../../domain/review/versioned-item.js";
import type { LiveQuestion } from "../../domain/catalogue/live-question.js";
import { contentEvent } from "../../domain/events.js";
import type { Ctx, Deps } from "../deps.js";
import { inSequence } from "../../../shared/kernel/in-sequence.js";

/**
 * Recalculates the stored liveness of an item and its dependants in the live catalogue projection
 * (UpdateLiveCatalogue). Fact → its anchors and questions; anchor → its questions; link set → the
 * fact's links; question → itself; exhibit → questions showing it.
 */
export async function recalculate(ctx: Ctx, deps: Deps, kind: ItemKind | "fact", itemId: string): Promise<void> {
  switch (kind) {
    case "fact":
    case "fact_core":
    case "link_set":
      return recalculateFact(ctx, deps, itemId);
    case "anchor":
      return recalculateAnchor(ctx, deps, itemId, true);
    case "question":
      return recalculateQuestion(ctx, deps, itemId);
    case "exhibit_alternative": {
      for (const q of await ctx.repos.content.questions.listByExhibit(itemId)) await recalculateQuestion(ctx, deps, q.id);
      // R16: the public copy follows after commit (SyncExhibitMedia on this event).
      await ctx.events.publish([contentEvent("ExhibitMediaChanged", deps.clock.now(), { exhibitId: itemId })]);
      return;
    }
  }
}

async function factLive(ctx: Ctx, factId: string): Promise<boolean> {
  const f = await ctx.repos.content.facts.find(factId);
  return f ? LivenessRules.fact({ available: f.item.isAvailable }) : false;
}

async function recalculateFact(ctx: Ctx, deps: Deps, factId: string): Promise<void> {
  const r = ctx.repos.content;
  const fact = await r.facts.find(factId);
  if (!fact) return;
  const links = (await r.linkSets.find(factId))?.liveLinks ?? [];
  const live = await factLive(ctx, factId);
  await r.catalogue.upsertFact({
    factId,
    live,
    language: fact.language,
    subject: fact.subject,
    mergedFrom: fact.lineage.mergedFrom,
    splitFrom: fact.lineage.splitFrom,
    mergedInto: fact.lineage.mergedInto,
    splitInto: fact.lineage.splitInto,
    links,
    approvedAt: fact.item.liveVersion?.reviewedAt ?? null,
  });
  for (const a of await r.anchors.listByFact(factId)) await recalculateAnchor(ctx, deps, a.id, false);
  for (const q of await r.questions.listByFact(factId)) await recalculateQuestion(ctx, deps, q.id);
}

async function recalculateAnchor(ctx: Ctx, deps: Deps, anchorId: string, cascade: boolean): Promise<void> {
  const r = ctx.repos.content;
  const anchor = await r.anchors.find(anchorId);
  if (!anchor) return;
  const content = anchor.liveContent ?? anchor.item.versions[0]?.content;
  if (!content) return;
  const live = LivenessRules.anchor({ available: anchor.item.isAvailable }, await factLive(ctx, anchor.factId));
  await r.catalogue.upsertAnchor({
    anchorId,
    factId: anchor.factId,
    sourceDocumentId: anchor.sourceDocumentId,
    live,
    editionLabel: content.editionLabel,
    pageNumbers: content.pageNumbers,
    indexNodeId: content.indexNodeId,
    positionType: content.positionType,
    tier: content.importance.tier,
    weight: content.importance.weight,
  });
  if (cascade) for (const q of await r.questions.listByAnchor(anchorId)) await recalculateQuestion(ctx, deps, q.id);
}

async function recalculateQuestion(ctx: Ctx, deps: Deps, questionId: string): Promise<void> {
  const r = ctx.repos.content;
  const q = await r.questions.find(questionId);
  if (!q) return;
  const liveVersion = q.item.liveVersion;
  const content = liveVersion?.content;
  if (!content || !liveVersion) {
    await r.catalogue.upsertQuestion({ questionId, sourceDocumentId: q.sourceDocumentId, live: false, factIds: q.factIds, anchorIds: [], snapshot: null });
    return;
  }
  const factsLive = await inSequence(content.factIds, (f) => factLive(ctx, f));
  const anchorsLive = await inSequence(content.anchorIds, async (id) => {
    const a = await r.anchors.find(id);
    return a ? LivenessRules.anchor({ available: a.item.isAvailable }, await factLive(ctx, a.factId)) : false;
  });
  const live = LivenessRules.question({ available: q.item.isAvailable }, factsLive, anchorsLive);
  let exhibitUrl: string | null = null;
  if (content.exhibitId) {
    const exhibit = await r.exhibits.find(content.exhibitId);
    const source = exhibit ? await r.sourceDocuments.find(exhibit.sourceDocumentId) : undefined;
    const ref = exhibit && source ? exhibit.learnerMediaRef(source.isOpen) : null;
    exhibitUrl = ref ? deps.media.publicUrl(ref) : null;
  }
  const snapshot: LiveQuestion = {
    questionId,
    version: liveVersion.number,
    type: content.type,
    body: content.body,
    exhibitUrl,
    modelAnswer: content.modelAnswer,
    rubric: content.rubric,
    rubricVersion: content.rubric.formatVersion,
    factIds: content.factIds,
    anchorIds: content.anchorIds,
    difficulty: content.difficulty,
  };
  await r.catalogue.upsertQuestion({ questionId, sourceDocumentId: q.sourceDocumentId, live, factIds: content.factIds, anchorIds: content.anchorIds, snapshot });
}
