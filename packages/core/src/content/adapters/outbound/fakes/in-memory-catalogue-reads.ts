import type { InMemoryTables } from "../../../../shared/adapters/fakes/in-memory-tables.js";
import type { CatalogueAnchorRow, CatalogueFactRow, CatalogueQuestionRow } from "../../../application/ports/catalogue-projection.js";
import type { CatalogueReads, SelectableFact, SessionConstraints } from "../../../application/ports/read-models.js";
import type { Scope } from "../../../domain/facts/value-objects/index.js";
import { IndexTree, type IndexTreeState } from "../../../domain/sources/index-tree.js";
import type { BrandContentLicenceState } from "../../../domain/sources/brand-content-licence.js";
import type { AnchorPreference } from "../../../public/catalogue-contract/anchor-preference.js";
import { effectiveImportance } from "../../../public/catalogue-contract/effective-importance.js";
import type { FactLineageRef, FactRef } from "../../../public/catalogue-contract/fact-ref.js";
import type { LiveQuestion } from "../../../public/catalogue-contract/live-question.js";

/**
 * CatalogueReads over the in-memory projection tables: the same rules as the SQL read model
 * (stored liveness, brand licence check, effective importance, live links only).
 */
export class InMemoryCatalogueReads implements CatalogueReads {
  constructor(private readonly t: InMemoryTables) {}

  private rows<R>(name: string): R[] {
    return [...this.t.table<R>(name).values()].map((r) => r.state);
  }

  private licensed(brandId: string | null, sourceDocumentId: string): boolean {
    if (brandId === null) return true;
    return this.t.table<BrandContentLicenceState>("brand_content_licences").get(`${brandId}:${sourceDocumentId}`)?.state.active ?? false;
  }

  async resolveScope(brandId: string | null, scope: Scope, preference?: AnchorPreference): Promise<FactRef[]> {
    if (!this.licensed(brandId, scope.sourceDocumentId)) return [];
    let nodeIds: Set<string> | null = null;
    if (scope.kind === "index_nodes") {
      const tree = this.t.table<IndexTreeState>("index_trees").get(scope.sourceDocumentId);
      nodeIds = tree ? IndexTree.restore(structuredClone(tree.state), tree.revision).subtreeIds(scope.nodeIds) : new Set(scope.nodeIds);
    }
    const inScope = (a: CatalogueAnchorRow) =>
      a.live &&
      a.sourceDocumentId === scope.sourceDocumentId &&
      (scope.kind === "index_nodes"
        ? a.indexNodeId !== null && (nodeIds?.has(a.indexNodeId) ?? false)
        : a.pageNumbers.some((n) => scope.ranges.some((r) => n >= r.from && n <= r.to)));
    const facts = new Map(this.rows<CatalogueFactRow>("catalogue_facts").map((f) => [f.factId, f]));
    const byFact = new Map<string, CatalogueAnchorRow[]>();
    for (const a of this.rows<CatalogueAnchorRow>("catalogue_anchors").filter(inScope)) byFact.set(a.factId, [...(byFact.get(a.factId) ?? []), a]);
    const out: FactRef[] = [];
    for (const [factId, anchors] of byFact) {
      const fact = facts.get(factId);
      if (!fact?.live) continue;
      const importance = effectiveImportance(anchors, preference);
      if (!importance) continue;
      out.push({
        factId,
        effectiveImportance: importance,
        anchorsInScope: anchors.map((a) => ({ anchorId: a.anchorId, pageNumbers: a.pageNumbers, indexNodeId: a.indexNodeId })),
        links: fact.links.filter((l) => facts.get(l.targetFactId)?.live),
        lineage: { mergedFrom: fact.mergedFrom, splitFrom: fact.splitFrom },
      });
    }
    return out.sort((a, b) => a.factId.localeCompare(b.factId));
  }

  async sessionBundle(brandId: string | null, sourceDocumentId: string, factIds: readonly string[], c: SessionConstraints): Promise<LiveQuestion[]> {
    if (!this.licensed(brandId, sourceDocumentId)) return [];
    const out = this.rows<CatalogueQuestionRow>("catalogue_questions")
      .filter((q) => q.live && q.snapshot && q.sourceDocumentId === sourceDocumentId && q.factIds.some((f) => factIds.includes(f)))
      .map((q) => q.snapshot as LiveQuestion)
      .filter((q) => (!c.types || c.types.includes(q.type)) && (!c.difficulties || c.difficulties.includes(q.difficulty)) && !c.exclude?.includes(q.questionId))
      .sort((a, b) => a.questionId.localeCompare(b.questionId));
    return c.limit ? out.slice(0, c.limit) : out;
  }

  async lineage(factIds: readonly string[]): Promise<FactLineageRef[]> {
    return this.rows<CatalogueFactRow>("catalogue_facts")
      .filter((f) => factIds.includes(f.factId))
      .map((f) => ({ factId: f.factId, mergedInto: f.mergedInto, splitInto: f.splitInto }));
  }

  async selectableFacts(sourceDocumentIds: readonly string[] | null, factIds?: readonly string[]): Promise<SelectableFact[]> {
    const facts = this.rows<CatalogueFactRow>("catalogue_facts").filter((f) => f.live && (!factIds || factIds.includes(f.factId)));
    const anchors = this.rows<CatalogueAnchorRow>("catalogue_anchors").filter((a) => a.live && (!sourceDocumentIds || sourceDocumentIds.includes(a.sourceDocumentId)));
    const questions = this.rows<CatalogueQuestionRow>("catalogue_questions");
    return facts
      .map((f) => {
        const mine = anchors.filter((a) => a.factId === f.factId);
        const counts: Record<string, number> = {};
        for (const q of questions) if (q.live && q.factIds.includes(f.factId)) counts[q.sourceDocumentId] = (counts[q.sourceDocumentId] ?? 0) + 1;
        return {
          factId: f.factId,
          approvedAt: f.approvedAt,
          anchors: mine.map((a) => ({
            anchorId: a.anchorId,
            sourceDocumentId: a.sourceDocumentId,
            pageNumbers: a.pageNumbers,
            indexNodeId: a.indexNodeId,
            positionType: a.positionType,
            tier: a.tier,
            weight: a.weight,
            editionLabel: a.editionLabel,
          })),
          questionCountBySource: counts,
        };
      })
      .filter((f) => f.anchors.length > 0);
  }
}
