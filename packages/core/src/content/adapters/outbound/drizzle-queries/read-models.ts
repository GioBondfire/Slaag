import { contentSchema as c } from "@slaag/db";
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { ContentReadModels, ReviewQueueRow, SourceFilter, WorkQueueRow } from "../../../application/ports/read-models.js";
import type { ItemKind } from "../../../domain/review/versioned-item.js";
import { drizzleCatalogueReads } from "./catalogue-reads.js";

/** A read the first pass does not implement in SQL yet (see CONTENT-IMPLEMENTATION.md › left). */
export class ReadModelNotImplemented extends Error {
  constructor(name: string) {
    super(`read model not implemented yet: ${name}`);
  }
}
const notYet = (name: string) => async (): Promise<never> => {
  throw new ReadModelNotImplemented(name);
};

/** Strips the "staff:" / "parent:" / "child:" prefix of a stored actor (the in-memory reads show the user ID). */
const who = (actor: string) => (actor.startsWith("system:") ? actor : actor.slice(actor.indexOf(":") + 1));

/** Version table, parent-ID column and a one-line summary expression per versioned item kind. */
function versionsOf(kind: ItemKind) {
  switch (kind) {
    case "fact_core":
      return { t: c.factCoreVersions, id: c.factCoreVersions.factId, summary: sql<string>`${c.factCoreVersions.canonicalStatement}`, source: null };
    case "anchor":
      return { t: c.anchorVersions, id: c.anchorVersions.anchorId, summary: sql<string>`${c.anchorVersions.verbatim}`, source: { t: c.anchors, id: c.anchors.id, col: c.anchors.sourceDocumentId } };
    case "link_set":
      return { t: c.linkSetVersions, id: c.linkSetVersions.factId, summary: sql<string>`'links'`, source: null };
    case "question":
      return { t: c.questionVersions, id: c.questionVersions.questionId, summary: sql<string>`${c.questionVersions.body}->>'prompt'`, source: { t: c.questions, id: c.questions.id, col: c.questions.sourceDocumentId } };
    case "exhibit_alternative":
      return {
        t: c.exhibitAlternativeVersions,
        id: c.exhibitAlternativeVersions.exhibitId,
        summary: sql<string>`${c.exhibitAlternativeVersions.description}`,
        source: { t: c.exhibits, id: c.exhibits.id, col: c.exhibits.sourceDocumentId },
      };
  }
}
const KIND_OF_QUEUE = { fact_cores: "fact_core", anchors: "anchor", link_sets: "link_set", questions: "question" } as const;

/**
 * SQL read models for the back-office screens. Implemented: pipeline status, review queues, work
 * queues, item history, brand content and the catalogue reads. The rest throw
 * ReadModelNotImplemented (first pass).
 */
export function drizzleReadModels(db: Db): ContentReadModels {
  const s = c.sourceDocuments;
  async function sourceIds(f: SourceFilter): Promise<string[] | null> {
    if (!f.sourceDocumentId && !f.seriesId) return null;
    const rows = await db
      .select({ id: s.id })
      .from(s)
      .where(and(f.sourceDocumentId ? eq(s.id, f.sourceDocumentId) : undefined, f.seriesId ? eq(s.seriesId, f.seriesId) : undefined));
    return rows.map((r) => r.id);
  }
  // biome-ignore lint: any text column
  const inSources = (col: any, ids: string[] | null) => (ids === null ? undefined : ids.length === 0 ? sql`false` : inArray(col, ids));

  async function work(f: SourceFilter, where: ReturnType<typeof sql>, detail: (r: Record<string, unknown>) => string): Promise<WorkQueueRow[]> {
    const pv = c.pageVersions;
    const rows = await db
      .select()
      .from(pv)
      .where(and(ne(pv.state, "superseded"), inSources(pv.sourceDocumentId, await sourceIds(f)), where))
      .orderBy(asc(pv.createdAt), asc(pv.id));
    return rows.map((p) => ({ pageVersionId: p.id, sourceDocumentId: p.sourceDocumentId, uploadId: p.uploadId, printedPageNumber: p.printedPageNumber, detail: detail(p) }));
  }

  return {
    pipeline: {
      async pipelineStatus(f) {
        const ids = await sourceIds(f);
        const docs = await db.select().from(s).where(inSources(s.id, ids)).orderBy(asc(s.title));
        if (docs.length === 0) return [];
        const docIds = docs.map((d) => d.id);
        const pv = c.pageVersions;
        const counts = await db
          .select({ sourceDocumentId: pv.sourceDocumentId, state: pv.state, n: sql<number>`count(*)::int` })
          .from(pv)
          .where(and(inArray(pv.sourceDocumentId, docIds), ne(pv.state, "superseded")))
          .groupBy(pv.sourceDocumentId, pv.state);
        const failures = await db.select().from(pv).where(and(inArray(pv.sourceDocumentId, docIds), eq(pv.state, "failed"), isNotNull(pv.failureStep)));
        const u = c.uploads;
        const renderFailures = await db.select().from(u).where(and(inArray(u.sourceDocumentId, docIds), eq(u.rendered, false), isNotNull(u.renderFailureReason)));
        const paused = await db.select().from(c.sourcePipelines).where(and(inArray(c.sourcePipelines.sourceDocumentId, docIds), isNotNull(c.sourcePipelines.pausedAt)));
        const cost = await db
          .select({ sourceDocumentId: pv.sourceDocumentId, n: sql<number>`coalesce(sum(${c.aiTasks.costMicroUsd}), 0)::bigint` })
          .from(c.aiTasks)
          .innerJoin(pv, sql`${pv.id} = ${c.aiTasks.subject}->>'pageVersionId'`)
          .where(inArray(pv.sourceDocumentId, docIds))
          .groupBy(pv.sourceDocumentId);
        return docs.map((d) => ({
          sourceDocumentId: d.id,
          title: d.title,
          seriesId: d.seriesId,
          paused: paused.some((p) => p.sourceDocumentId === d.id),
          countsByState: Object.fromEntries(counts.filter((x) => x.sourceDocumentId === d.id).map((x) => [x.state, x.n])),
          failures: [
            ...renderFailures
              .filter((x) => x.sourceDocumentId === d.id)
              .map((x) => ({
                pageVersionId: null,
                uploadId: x.id,
                step: "render",
                reason: x.renderFailureReason ?? "",
                kind: "free",
                attempts: x.renderAttempts,
                retryable: x.renderFailureRetryable ?? true,
                retryAt: x.renderRetryAt,
              })),
            ...failures
              .filter((p) => p.sourceDocumentId === d.id)
              .map((p) => ({
                pageVersionId: p.id,
                uploadId: p.uploadId,
                step: p.failureStep ?? "",
                reason: p.failureReason ?? "",
                kind: p.failureKind ?? "",
                attempts: (p.attempts as Record<string, number>)[p.failureStep ?? ""] ?? 0,
                retryable: true,
                retryAt: p.failureRetryAt,
              })),
          ],
          aiCostMicroUsd: Number(cost.find((x) => x.sourceDocumentId === d.id)?.n ?? 0),
        }));
      },
    },

    reviewQueues: {
      async queue(kind, f) {
        const ids = await sourceIds(f);
        let out: ReviewQueueRow[] = [];
        if (kind === "candidates") {
          const t = c.factCandidates;
          const rows = await db
            .select()
            .from(t)
            .where(and(eq(t.status, "proposed"), eq(t.review, "curator_queue"), inSources(t.sourceDocumentId, ids)));
          out = rows.map((r) => {
            const history = r.history as { at: string }[];
            const last = history.at(-1);
            return { itemKind: "fact_candidate", itemId: r.id, version: null, sourceDocumentId: r.sourceDocumentId, summary: r.canonicalStatement, doubts: r.doubts, since: last ? new Date(last.at) : new Date(0) };
          });
        } else if (kind === "problem_reports") {
          const rows = await db.select().from(c.problemReports).where(eq(c.problemReports.status, "open"));
          out = rows.map((p) => ({ itemKind: "problem_report", itemId: p.id, version: p.questionVersion, sourceDocumentId: null, summary: p.reason, doubts: [], since: p.reportedAt }));
        } else if (kind === "spot_checks") {
          const t = c.spotChecks;
          const rows = await db.select().from(t).where(and(isNull(t.verdict), inSources(t.sourceDocumentId, ids)));
          out = rows.map((r) => ({ itemKind: "spot_check", itemId: r.id, version: r.version, sourceDocumentId: r.sourceDocumentId, summary: `${r.itemKind}:${r.itemId}`, doubts: [], since: r.drawnAt }));
        } else if (kind === "sampled_questions") {
          const b = c.reviewBatches;
          const q = c.reviewBatchQuestions;
          const rows = await db
            .select({ batchId: b.id, questionId: q.questionId, sourceDocumentId: b.sourceDocumentId, openedAt: b.openedAt })
            .from(q)
            .innerJoin(b, eq(b.id, q.batchId))
            .where(and(eq(b.status, "open"), eq(q.sampled, true), isNull(q.verdict), inSources(b.sourceDocumentId, ids)));
          out = rows.map((r) => ({ itemKind: "question", itemId: r.questionId, version: null, sourceDocumentId: r.sourceDocumentId, summary: r.batchId, doubts: [], since: r.openedAt }));
        } else {
          const itemKind = KIND_OF_QUEUE[kind];
          const v = versionsOf(itemKind);
          const vt = v.t as typeof c.factCoreVersions;
          const base = db
            .select({ itemId: v.id, number: vt.number, summary: v.summary, doubts: vt.doubts, createdAt: vt.createdAt, ...(v.source ? { sourceDocumentId: v.source.col } : {}) })
            .from(vt);
          const joined = v.source ? base.innerJoin(v.source.t, eq(v.source.id, v.id)) : base;
          const rows = (await joined.where(and(eq(vt.state, "in_review"), eq(vt.queue, "curator_queue"), v.source ? inSources(v.source.col, ids) : undefined))) as {
            itemId: string;
            number: number;
            summary: string | null;
            doubts: string[] | null;
            createdAt: Date;
            sourceDocumentId?: string;
          }[];
          out = rows.map((r) => ({ itemKind, itemId: r.itemId, version: r.number, sourceDocumentId: r.sourceDocumentId ?? null, summary: (r.summary ?? "").slice(0, 120), doubts: r.doubts ?? [], since: r.createdAt }));
        }
        return out.sort((x, y) => x.since.getTime() - y.since.getTime());
      },
    },

    workQueues: {
      pageNumberQueue: (f) => work(f, sql`${c.pageVersions.printedPageNumber} is null and ${c.pageVersions.transcription} is not null`, () => "page_number_missing"),
      unplacedQueue: (f) => work(f, sql`${c.pageVersions.placementStatus} = 'unplaced'`, () => "unplaced"),
      rephotoQueue: (f) =>
        work(f, sql`${c.pageVersions.state} = 'flagged_for_rephoto'`, (p) => {
          const q = p.quality as { readable: boolean; reasons?: string[] } | null;
          return (q && !q.readable ? (q.reasons ?? []) : []).join(", ");
        }),
    },

    history: {
      async history(itemKind, itemId) {
        const v = versionsOf(itemKind);
        const vt = v.t as typeof c.factCoreVersions;
        const versions = await db.select().from(vt).where(eq(v.id, itemId)).orderBy(asc(vt.number));
        if (versions.length === 0) return undefined;
        const tl = c.transitionLog;
        const transitions = await db.select().from(tl).where(and(eq(tl.itemKind, itemKind), eq(tl.itemId, itemId))).orderBy(asc(tl.seq));
        return {
          itemKind,
          itemId,
          versions: versions.map((x) => ({
            number: x.number,
            state: x.state,
            createdBy: who(x.createdBy),
            createdAt: x.createdAt,
            approval: x.approval,
            editImpact: x.editImpact,
            feedback: x.feedback,
          })),
          transitions: transitions.map((x) => ({ at: x.at, by: who(x.by), version: x.version, from: x.from, to: x.to, reason: x.reason })),
        };
      },
    },

    brandContent: {
      async licensedSources(brandId) {
        const l = c.brandContentLicences;
        return db
          .select({ sourceDocumentId: s.id, title: s.title, type: s.type })
          .from(l)
          .innerJoin(s, eq(s.id, l.sourceDocumentId))
          .where(and(eq(l.brandId, brandId), eq(l.active, true)))
          .orderBy(asc(s.title));
      },
      async isLicensed(brandId, sourceDocumentId) {
        const l = c.brandContentLicences;
        const [r] = await db.select({ active: l.active }).from(l).where(and(eq(l.brandId, brandId), eq(l.sourceDocumentId, sourceDocumentId)));
        return r?.active ?? false;
      },
    },

    coverage: { coverage: notYet("coverage") },
    spotChecks: { errorRates: notYet("spotChecks.errorRates") },
    runLog: { runs: notYet("runLog") },
    traceability: { trace: notYet("traceability") },
    exhibits: { needingAlternatives: notYet("exhibits.needingAlternatives") },
    routePerformance: { performance: notYet("routePerformance") },
    catalogue: drizzleCatalogueReads(db),
  };
}
