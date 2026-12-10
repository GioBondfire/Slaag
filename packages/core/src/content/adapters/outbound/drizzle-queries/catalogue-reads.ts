import { contentSchema as c } from "@slaag/db";
import { and, arrayOverlaps, asc, eq, inArray, sql } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { CatalogueAnchorRow, CatalogueFactRow } from "../../../application/ports/catalogue-projection.js";
import type { CatalogueReads, SelectableFact } from "../../../application/ports/read-models.js";
import type { FactLink } from "../../../domain/facts/fact-link-set.js";
import { effectiveImportance } from "../../../public/catalogue-contract/effective-importance.js";
import type { FactRef } from "../../../public/catalogue-contract/fact-ref.js";
import type { LiveQuestion } from "../../../public/catalogue-contract/live-question.js";
import { indexTreeRepository } from "../drizzle-repositories/sources.repositories.js";
import { reviveJson } from "../drizzle-repositories/support.js";

/**
 * CatalogueReads over content.catalogue_*: stored liveness, the brand licence check, effective
 * importance and live links only (the same rules as the in-memory reads).
 */
export function drizzleCatalogueReads(db: Db): CatalogueReads {
  async function licensed(brandId: string | null, sourceDocumentId: string): Promise<boolean> {
    if (brandId === null) return true;
    const [l] = await db
      .select({ active: c.brandContentLicences.active })
      .from(c.brandContentLicences)
      .where(and(eq(c.brandContentLicences.brandId, brandId), eq(c.brandContentLicences.sourceDocumentId, sourceDocumentId)));
    return l?.active ?? false;
  }
  const liveFacts = async (ids: string[]) =>
    ids.length === 0 ? [] : ((await db.select().from(c.catalogueFacts).where(inArray(c.catalogueFacts.factId, ids))) as unknown as CatalogueFactRow[]);

  return {
    async resolveScope(brandId, scope, preference) {
      if (!(await licensed(brandId, scope.sourceDocumentId))) return [];
      const a = c.catalogueAnchors;
      let where = and(eq(a.live, true), eq(a.sourceDocumentId, scope.sourceDocumentId));
      if (scope.kind === "index_nodes") {
        // The tree is small and read whole; subtree expansion is a domain rule.
        const tree = await indexTreeRepository(db).find(scope.sourceDocumentId);
        const nodeIds = [...(tree ? tree.subtreeIds(scope.nodeIds) : new Set(scope.nodeIds))];
        if (nodeIds.length === 0) return [];
        where = and(where, inArray(a.indexNodeId, nodeIds));
      } else {
        const ranges = scope.ranges.map((r) => sql`exists (select 1 from unnest(${a.pageNumbers}) n where n between ${r.from} and ${r.to})`);
        if (ranges.length === 0) return [];
        where = and(where, sql`(${sql.join(ranges, sql` or `)})`);
      }
      const anchors = (await db.select().from(a).where(where)) as unknown as CatalogueAnchorRow[];
      const byFact = new Map<string, CatalogueAnchorRow[]>();
      for (const row of anchors) byFact.set(row.factId, [...(byFact.get(row.factId) ?? []), row]);
      const facts = new Map((await liveFacts([...byFact.keys()])).map((f) => [f.factId, f]));
      const targets = [...new Set([...facts.values()].flatMap((f) => (f.links as FactLink[]).map((l) => l.targetFactId)))];
      const liveTargets = new Set((await liveFacts(targets)).filter((f) => f.live).map((f) => f.factId));
      const out: FactRef[] = [];
      for (const [factId, mine] of byFact) {
        const fact = facts.get(factId);
        if (!fact?.live) continue;
        const importance = effectiveImportance(mine, preference);
        if (!importance) continue;
        out.push({
          factId,
          effectiveImportance: importance,
          anchorsInScope: mine.map((x) => ({ anchorId: x.anchorId, pageNumbers: x.pageNumbers, indexNodeId: x.indexNodeId })),
          links: (fact.links as FactLink[]).filter((l) => liveTargets.has(l.targetFactId)),
          lineage: { mergedFrom: fact.mergedFrom, splitFrom: fact.splitFrom },
        });
      }
      return out.sort((x, y) => x.factId.localeCompare(y.factId));
    },

    async sessionBundle(brandId, sourceDocumentId, factIds, k) {
      if (factIds.length === 0 || !(await licensed(brandId, sourceDocumentId))) return [];
      const q = c.catalogueQuestions;
      const rows = await db
        .select({ snapshot: q.snapshot })
        .from(q)
        .where(and(eq(q.live, true), eq(q.sourceDocumentId, sourceDocumentId), arrayOverlaps(q.factIds, [...factIds]), sql`${q.snapshot} is not null`))
        .orderBy(asc(q.questionId));
      const out = rows
        .map((r) => reviveJson(r.snapshot) as LiveQuestion)
        .filter((x) => (!k.types || k.types.includes(x.type)) && (!k.difficulties || k.difficulties.includes(x.difficulty)) && !k.exclude?.includes(x.questionId));
      return k.limit ? out.slice(0, k.limit) : out;
    },

    async lineage(factIds) {
      return (await liveFacts([...factIds])).map((f) => ({ factId: f.factId, mergedInto: f.mergedInto, splitInto: f.splitInto }));
    },

    async selectableFacts(sourceDocumentIds, factIds) {
      const f = c.catalogueFacts;
      const a = c.catalogueAnchors;
      const facts = await db
        .select()
        .from(f)
        .where(and(eq(f.live, true), factIds ? (factIds.length ? inArray(f.factId, [...factIds]) : sql`false`) : undefined));
      if (facts.length === 0) return [];
      const ids = facts.map((x) => x.factId);
      const anchors = await db
        .select()
        .from(a)
        .where(and(eq(a.live, true), inArray(a.factId, ids), sourceDocumentIds ? (sourceDocumentIds.length ? inArray(a.sourceDocumentId, [...sourceDocumentIds]) : sql`false`) : undefined));
      const counts = await db
        .select({ factId: sql<string>`f`, sourceDocumentId: c.catalogueQuestions.sourceDocumentId, n: sql<number>`count(*)::int` })
        .from(sql`${c.catalogueQuestions}, unnest(${c.catalogueQuestions.factIds}) f`)
        .where(and(eq(c.catalogueQuestions.live, true), sql`f = any(${ids})`))
        .groupBy(sql`f`, c.catalogueQuestions.sourceDocumentId);
      return facts
        .map((x): SelectableFact => {
          const questionCountBySource: Record<string, number> = {};
          for (const n of counts) if (n.factId === x.factId) questionCountBySource[n.sourceDocumentId] = n.n;
          return {
            factId: x.factId,
            approvedAt: x.approvedAt,
            anchors: anchors
              .filter((y) => y.factId === x.factId)
              .map((y) => ({
                anchorId: y.anchorId,
                sourceDocumentId: y.sourceDocumentId,
                pageNumbers: y.pageNumbers,
                indexNodeId: y.indexNodeId,
                positionType: y.positionType,
                tier: y.tier,
                weight: y.weight,
                editionLabel: y.editionLabel,
              })),
            questionCountBySource,
          };
        })
        .filter((x) => x.anchors.length > 0);
    },
  };
}
