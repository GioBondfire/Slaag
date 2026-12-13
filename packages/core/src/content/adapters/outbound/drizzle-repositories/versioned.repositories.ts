import { contentSchema as c } from "@slaag/db";
import { arrayOverlaps, asc, inArray, notInArray, sql } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { AnchorRepository, ExhibitRepository, FactRepository, LinkSetRepository, QuestionRepository } from "../../../application/ports/repositories.js";
import { Exhibit, type ExhibitAlternative, type ExhibitState } from "../../../domain/facts/exhibit.js";
import { Fact, type FactState } from "../../../domain/facts/fact.js";
import type { FactCore } from "../../../domain/facts/fact-core.js";
import { type FactLink, FactLinkSet, type FactLinkSetState } from "../../../domain/facts/fact-link-set.js";
import { type AnchorContent, SourceAnchor, type SourceAnchorState } from "../../../domain/facts/source-anchor.js";
import { Question, type QuestionContent, type QuestionState } from "../../../domain/questions/question.js";
import type { Version } from "../../../domain/review/version.js";
import { refsFromColumns, refsToColumns } from "./sources.repositories.js";
import { and, compact, eq, rootRepository } from "./support.js";
import { itemChildren, itemFromRows, retirementRow, versionFromRow, versionMetaRow } from "./versioned-support.js";

type Row = Record<string, unknown>;

export function factRepository(db: Db): FactRepository {
  const base = rootRepository<FactState, Fact>({
    db,
    name: "Fact",
    table: c.facts,
    whereId: (id) => eq(c.facts.id, id),
    idOf: (r) => r.id as string,
    toRow: (s) => ({ id: s.id, language: s.language, subject: s.subject, ...s.lineage, createdAt: s.createdAt, ...retirementRow(s.item) }),
    fromRow: (r, ch) => ({
      id: r.id as string,
      language: r.language as string,
      subject: r.subject as string,
      createdAt: r.createdAt as Date,
      lineage: { mergedFrom: r.mergedFrom as string[], splitFrom: (r.splitFrom as string) ?? null, mergedInto: (r.mergedInto as string) ?? null, splitInto: r.splitInto as string[] },
      item: itemFromRows<FactCore>(
        r,
        (ch.versions as Row[]).map((v) =>
          versionFromRow(v, { canonicalStatement: v.canonicalStatement, paraphrases: v.paraphrases, factType: v.factType, keyTerms: v.keyTerms } as FactCore),
        ),
        ch,
      ),
    }),
    restore: Fact.restore,
    children: [
      {
        name: "versions",
        table: c.factCoreVersions,
        whereParent: (id) => eq(c.factCoreVersions.factId, id),
        toRows: (s) => s.item.versions.map((v) => ({ factId: s.id, ...versionMetaRow(v), ...v.content })),
      },
      ...itemChildren("fact_core"),
    ],
  });
  return { ...base, listByIds: (ids) => (ids.length === 0 ? Promise.resolve([]) : base.findWhere(inArray(c.facts.id, [...ids]))) };
}

const anchorContentRow = (a: AnchorContent) => ({
  pageVersionIds: a.pageVersionIds,
  pageNumbers: a.pageNumbers,
  editionLabel: a.editionLabel,
  section: a.section,
  regionPageVersionId: a.region.pageVersionId,
  x: a.region.x,
  y: a.region.y,
  width: a.region.width,
  height: a.region.height,
  continuesOnPageVersionId: a.region.continuesOn?.pageVersionId ?? null,
  continuesOn: a.region.continuesOn ?? null,
  verbatim: a.verbatim,
  indexNodeId: a.indexNodeId,
  ...refsToColumns(a.standardRefs),
  standardOverride: a.standardOverride,
  positionType: a.positionType,
  importanceTier: a.importance.tier,
  importanceWeight: a.importance.weight,
  importanceSignal: a.importance.signal ?? null,
});

const anchorContentOf = (v: Row, sourceDocumentId: string): AnchorContent => ({
  sourceDocumentId,
  pageVersionIds: v.pageVersionIds as string[],
  pageNumbers: v.pageNumbers as number[],
  editionLabel: (v.editionLabel as string) ?? null,
  section: (v.section as string) ?? null,
  region: {
    pageVersionId: v.regionPageVersionId as string,
    x: v.x as number,
    y: v.y as number,
    width: v.width as number,
    height: v.height as number,
    ...(v.continuesOn ? { continuesOn: v.continuesOn as NonNullable<AnchorContent["region"]["continuesOn"]> } : {}),
  },
  verbatim: v.verbatim as string,
  indexNodeId: (v.indexNodeId as string) ?? null,
  standardRefs: refsFromColumns(v),
  standardOverride: v.standardOverride as boolean,
  positionType: v.positionType as AnchorContent["positionType"],
  importance: compact({ tier: v.importanceTier, weight: v.importanceWeight, signal: v.importanceSignal }) as AnchorContent["importance"],
});

export function anchorRepository(db: Db): AnchorRepository {
  const av = c.anchorVersions;
  const base = rootRepository<SourceAnchorState, SourceAnchor>({
    db,
    name: "SourceAnchor",
    table: c.anchors,
    whereId: (id) => eq(c.anchors.id, id),
    idOf: (r) => r.id as string,
    toRow: (s) => ({ id: s.id, factId: s.factId, sourceDocumentId: s.sourceDocumentId, ...retirementRow(s.item) }),
    fromRow: (r, ch) => ({
      id: r.id as string,
      factId: r.factId as string,
      sourceDocumentId: r.sourceDocumentId as string,
      item: itemFromRows<AnchorContent>(r, (ch.versions as Row[]).map((v) => versionFromRow(v, anchorContentOf(v, r.sourceDocumentId as string))), ch),
    }),
    restore: SourceAnchor.restore,
    children: [
      { name: "versions", table: av, whereParent: (id) => eq(av.anchorId, id), toRows: (s) => s.item.versions.map((v) => ({ anchorId: s.id, ...versionMetaRow(v), ...anchorContentRow(v.content) })) },
      ...itemChildren("anchor"),
    ],
  });
  const withVersionWhere = (cond: ReturnType<typeof sql>) => base.findWhere(sql`${c.anchors.id} in (select ${av.anchorId} from ${av} where ${cond})`);
  return {
    ...base,
    listByFact: (id) => base.findWhere(eq(c.anchors.factId, id)),
    listBySource: (id) => base.findWhere(eq(c.anchors.sourceDocumentId, id)),
    listByPageVersion: (id) => withVersionWhere(sql`${av.pageVersionIds} @> array[${id}]::text[]`),
    listByStandardNodes: async (nodeIds, language, subject) => {
      if (nodeIds.length === 0) return [];
      const anchors = await withVersionWhere(arrayOverlaps(av.standardNodeIds, [...nodeIds]));
      if (anchors.length === 0) return [];
      const factIds = [...new Set(anchors.map((a) => a.factId))];
      const ok = new Set(
        (await db.select({ id: c.facts.id }).from(c.facts).where(and(inArray(c.facts.id, factIds), eq(c.facts.language, language), eq(c.facts.subject, subject)))).map((f) => f.id),
      );
      return anchors.filter((a) => ok.has(a.factId));
    },
  };
}

export function linkSetRepository(db: Db): LinkSetRepository {
  const base = rootRepository<FactLinkSetState, FactLinkSet>({
    db,
    name: "FactLinkSet",
    table: c.linkSets,
    whereId: (id) => eq(c.linkSets.factId, id),
    idOf: (r) => r.factId as string,
    toRow: (s) => ({ factId: s.id, ...retirementRow(s.item) }),
    fromRow: (r, ch) => {
      const links = ch.links as Row[];
      const versions: Version<FactLink[]>[] = (ch.versions as Row[]).map((v) =>
        versionFromRow(
          v,
          links
            .filter((l) => l.version === v.number)
            .map((l) => ({ type: l.type, targetFactId: l.targetFactId, ...(l.position === null ? {} : { position: l.position }) }) as FactLink),
        ),
      );
      return { id: r.factId as string, item: itemFromRows(r, versions, ch) };
    },
    restore: FactLinkSet.restore,
    children: [
      { name: "versions", table: c.linkSetVersions, whereParent: (id) => eq(c.linkSetVersions.factId, id), toRows: (s) => s.item.versions.map((v) => ({ factId: s.id, ...versionMetaRow(v) })) },
      {
        name: "links",
        table: c.factLinks,
        whereParent: (id) => eq(c.factLinks.factId, id),
        orderBy: asc(c.factLinks.ord),
        toRows: (s) =>
          s.item.versions.flatMap((v) =>
            v.content.map((l, ord) => ({ factId: s.id, version: v.number, ord, type: l.type, targetFactId: l.targetFactId, position: l.position ?? null })),
          ),
      },
      ...itemChildren("link_set"),
    ],
  });
  return {
    ...base,
    listPointingAt: (ids) =>
      ids.length === 0
        ? Promise.resolve([])
        : base.findWhere(
            and(
              notInArray(c.linkSets.factId, [...ids]),
              sql`${c.linkSets.factId} in (select ${c.factLinks.factId} from ${c.factLinks} where ${inArray(c.factLinks.targetFactId, [...ids])})`,
            ),
          ),
  };
}

export function exhibitRepository(db: Db): ExhibitRepository {
  const ev = c.exhibitAlternativeVersions;
  const base = rootRepository<ExhibitState, Exhibit>({
    db,
    name: "Exhibit",
    table: c.exhibits,
    whereId: (id) => eq(c.exhibits.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ item, region, ...s }) => ({ ...s, x: region.x, y: region.y, width: region.width, height: region.height, ...retirementRow(item) }),
    fromRow: (r, ch) => ({
      id: r.id as string,
      sourceDocumentId: r.sourceDocumentId as string,
      pageVersionId: r.pageVersionId as string,
      // An exhibit crop lies on one page: the region's page is the exhibit's page version.
      region: { pageVersionId: r.pageVersionId as string, x: r.x as number, y: r.y as number, width: r.width as number, height: r.height as number },
      type: r.type as ExhibitState["type"],
      caption: r.caption as string,
      mediaRef: r.mediaRef as string,
      linkedFactIds: r.linkedFactIds as string[],
      item: itemFromRows<ExhibitAlternative>(r, (ch.versions as Row[]).map((v) => versionFromRow(v, { mediaRef: v.mediaRef as string, description: v.description as string })), ch),
    }),
    restore: Exhibit.restore,
    children: [
      { name: "versions", table: ev, whereParent: (id) => eq(ev.exhibitId, id), toRows: (s) => s.item.versions.map((v) => ({ exhibitId: s.id, ...versionMetaRow(v), ...v.content })) },
      ...itemChildren("exhibit_alternative"),
    ],
  });
  return {
    ...base,
    listByPageVersion: (id) => base.findWhere(eq(c.exhibits.pageVersionId, id)),
    listBySource: (id) => base.findWhere(eq(c.exhibits.sourceDocumentId, id)),
    listByFact: (id) => base.findWhere(sql`${c.exhibits.linkedFactIds} @> array[${id}]::text[]`),
  };
}

export function questionRepository(db: Db): QuestionRepository {
  const qv = c.questionVersions;
  const base = rootRepository<QuestionState, Question>({
    db,
    name: "Question",
    table: c.questions,
    whereId: (id) => eq(c.questions.id, id),
    idOf: (r) => r.id as string,
    toRow: (s) => ({ id: s.id, sourceDocumentId: s.sourceDocumentId, generationRunId: s.generationRunId, ...retirementRow(s.item) }),
    fromRow: (r, ch) => ({
      id: r.id as string,
      sourceDocumentId: r.sourceDocumentId as string,
      generationRunId: (r.generationRunId as string) ?? null,
      item: itemFromRows<QuestionContent>(
        r,
        (ch.versions as Row[]).map((v) =>
          versionFromRow(v, {
            type: v.type,
            difficulty: v.difficulty,
            factIds: v.factIds,
            anchorIds: v.anchorIds,
            basis: v.basis,
            body: v.body,
            modelAnswer: v.modelAnswer,
            rubric: v.rubric,
            exhibitId: v.exhibitId ?? null,
          } as QuestionContent),
        ),
        ch,
      ),
    }),
    restore: Question.restore,
    children: [
      { name: "versions", table: qv, whereParent: (id) => eq(qv.questionId, id), toRows: (s) => s.item.versions.map((v) => ({ questionId: s.id, ...versionMetaRow(v), ...v.content })) },
      ...itemChildren("question"),
    ],
  });
  /** As the in-memory repository: matches on the latest version's content. */
  const byLatest = (cond: ReturnType<typeof sql>) =>
    base.findWhere(
      sql`${c.questions.id} in (select v.question_id from ${qv} v where v.number = (select max(number) from ${qv} w where w.question_id = v.question_id) and ${cond})`,
    );
  return {
    ...base,
    listByFact: (id) => byLatest(sql`v.fact_ids @> array[${id}]::text[]`),
    listByAnchor: (id) => byLatest(sql`v.anchor_ids @> array[${id}]::text[]`),
    listByExhibit: (id) => byLatest(sql`v.exhibit_id = ${id}`),
    listByGenerationRun: (id) => base.findWhere(eq(c.questions.generationRunId, id)),
  };
}

