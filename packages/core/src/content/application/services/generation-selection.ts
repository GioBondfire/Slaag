import type { SourceAnchor } from "../../domain/facts/source-anchor.js";
import { BasisPolicy } from "../../domain/questions/basis-policy.js";
import type { FactSelection } from "../../domain/questions/fact-selection.js";
import { GenerationDefaultsPolicy, GROUP_TYPES } from "../../domain/questions/generation-defaults-policy.js";
import type { GenerationOptions, GenerationUnit } from "../../domain/questions/generation-run.js";
import type { Ctx } from "../deps.js";

/**
 * Resolves a fact selection into generation units: one per (approved fact, source document), with
 * the default or overridden count, the question types for the fact type and the effective basis.
 * Facts still in Gate 1 and retired or held items are skipped. v1 writes single-fact units only;
 * group types (ordering of a "part of" group, paragraph) are left (CONTENT-IMPLEMENTATION.md).
 */
export async function selectUnits(ctx: Ctx, selection: FactSelection, options: GenerationOptions): Promise<GenerationUnit[]> {
  const r = ctx.repos.content;
  let anchors: SourceAnchor[] = [];
  if (selection.kind === "hand_picked") {
    for (const f of selection.factIds) anchors.push(...(await r.anchors.listByFact(f)));
    if (selection.sourceDocumentIds?.length) anchors = anchors.filter((a) => selection.sourceDocumentIds?.includes(a.sourceDocumentId));
  } else {
    for (const s of selection.sourceDocumentIds) anchors.push(...(await r.anchors.listBySource(s)));
  }
  anchors = anchors.filter((a) => a.item.isAvailable && a.liveContent);

  if (selection.kind === "by_structure") {
    const nodes = new Set<string>();
    for (const s of selection.sourceDocumentIds) {
      const tree = await r.indexTrees.find(s);
      if (tree && selection.indexNodeIds?.length) for (const n of tree.subtreeIds(selection.indexNodeIds)) nodes.add(n);
    }
    anchors = anchors.filter((a) => {
      const c = a.liveContent;
      if (!c) return false;
      if (c.indexNodeId && nodes.has(c.indexNodeId)) return true;
      return (selection.pageRanges ?? []).some((p) => p.sourceDocumentId === a.sourceDocumentId && c.pageNumbers.some((n) => n >= p.from && n <= p.to));
    });
  }
  const since = selection.kind === "approved_since" ? (selection.since === "last_run" ? await r.generationRuns.latestCompletedAt() : selection.since) : undefined;

  const units: GenerationUnit[] = [];
  const openness = new Map<string, boolean>();
  for (const a of anchors) {
    const fact = await r.facts.find(a.factId);
    const core = fact?.core;
    if (!fact || !core || !fact.item.isAvailable) continue;
    if (since && (fact.item.liveVersion?.reviewedAt ?? new Date(0)) < since) continue;
    if (selection.kind === "ready_for_questions" && (await r.questions.listByAnchor(a.id)).some((q) => !q.item.isRetired)) continue;
    const content = a.liveContent;
    if (!content) continue;
    const key = `${fact.id}@${a.sourceDocumentId}`;
    if (units.some((u) => u.key === key)) {
      units.find((u) => u.key === key)?.anchorIds.push(a.id);
      continue;
    }
    if (!openness.has(a.sourceDocumentId)) openness.set(a.sourceDocumentId, (await r.sourceDocuments.load(a.sourceDocumentId)).openness === "open");
    const defaults = GenerationDefaultsPolicy.defaultsFor(content.importance.tier, core.factType);
    const types = (options.types.length > 0 ? options.types : defaults.types).filter(
      (t) => !GROUP_TYPES.includes(t) || t === "missing_step",
    );
    const count = options.countOverrides[fact.id] ?? defaults.count;
    if (count <= 0 || types.length === 0) continue;
    units.push({
      key,
      sourceDocumentId: a.sourceDocumentId,
      factIds: [fact.id],
      anchorIds: [a.id],
      count,
      types,
      basis: BasisPolicy.effective(options.basis, openness.get(a.sourceDocumentId) ?? false),
    });
  }
  return units;
}
