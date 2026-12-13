import { contentSchema as c } from "@slaag/db";
import { asc, isNotNull, lte, ne, sql } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { PageVersionRepository, Repository, SeriesRepository, UploadRepository } from "../../../application/ports/repositories.js";
import type { StandardNodeRef } from "../../../domain/facts/value-objects/index.js";
import { SourcePipeline, type SourcePipelineState } from "../../../domain/ingestion/source-pipeline.js";
import { BrandContentLicence, type BrandContentLicenceState } from "../../../domain/sources/brand-content-licence.js";
import { IndexTree, type IndexTreeState } from "../../../domain/sources/index-tree.js";
import { Page, type PageState } from "../../../domain/sources/page.js";
import { PageVersion, type PageVersionState } from "../../../domain/sources/page-version.js";
import { Series, type SeriesState } from "../../../domain/sources/series.js";
import { SourceDocument, type SourceDocumentState } from "../../../domain/sources/source-document.js";
import { Upload, type UploadState } from "../../../domain/sources/upload.js";
import { actorRefOf, actorText, and, compact, eq, rootRepository } from "./support.js";

type Row = Record<string, unknown>;

/** Standard refs are stored as two parallel arrays (standard IDs, node IDs). */
export const refsToColumns = (refs: StandardNodeRef[]) => ({ standardIds: refs.map((r) => r.standardId), standardNodeIds: refs.map((r) => r.nodeId) });
export const refsFromColumns = (r: Row): StandardNodeRef[] =>
  (r.standardIds as string[]).map((standardId, i) => ({ standardId, nodeId: (r.standardNodeIds as string[])[i] as string }));

export function seriesRepository(db: Db): SeriesRepository {
  const base = rootRepository<SeriesState, Series>({
    db,
    name: "Series",
    table: c.series,
    whereId: (id) => eq(c.series.id, id),
    idOf: (r) => r.id as string,
    toRow: (s) => ({ id: s.id, name: s.name, logoRef: s.logoRef, notes: s.notes }),
    fromRow: (r) => ({ id: r.id as string, name: r.name as string, logoRef: (r.logoRef as string) ?? null, notes: r.notes as string }),
    restore: Series.restore,
  });
  return { ...base, findByName: async (name) => (await base.findWhere(sql`lower(${c.series.name}) = ${name.toLowerCase()}`))[0] };
}

export function sourceDocumentRepository(db: Db): Repository<SourceDocument> {
  return rootRepository<SourceDocumentState, SourceDocument>({
    db,
    name: "SourceDocument",
    table: c.sourceDocuments,
    whereId: (id) => eq(c.sourceDocuments.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ tableOfContents, ...s }) => ({ ...s, tocFileId: tableOfContents?.sourceFileId ?? null, tocRevision: tableOfContents?.revision ?? null }),
    fromRow: (r) => {
      const { tocFileId, tocRevision, revision: _rev, ...rest } = r;
      return { ...(rest as unknown as SourceDocumentState), tableOfContents: tocFileId ? { sourceFileId: tocFileId as string, revision: tocRevision as string } : null };
    },
    restore: SourceDocument.restore,
  });
}

export function brandLicenceRepository(db: Db): Repository<BrandContentLicence> {
  const where = (id: string) => {
    const i = id.indexOf(":");
    return and(eq(c.brandContentLicences.brandId, id.slice(0, i)), eq(c.brandContentLicences.sourceDocumentId, id.slice(i + 1)));
  };
  return rootRepository<BrandContentLicenceState, BrandContentLicence>({
    db,
    name: "BrandContentLicence",
    table: c.brandContentLicences,
    whereId: where,
    idOf: (r) => BrandContentLicence.licenceId(r.brandId as string, r.sourceDocumentId as string),
    toRow: (s) => ({ brandId: s.brandId, sourceDocumentId: s.sourceDocumentId, active: s.active, changedBy: actorText(s.changedBy), changedAt: s.changedAt }),
    fromRow: (r) => ({
      id: BrandContentLicence.licenceId(r.brandId as string, r.sourceDocumentId as string),
      brandId: r.brandId as string,
      sourceDocumentId: r.sourceDocumentId as string,
      active: r.active as boolean,
      changedBy: actorRefOf(r.changedBy as string),
      changedAt: r.changedAt as Date,
    }),
    restore: BrandContentLicence.restore,
  });
}

export function indexTreeRepository(db: Db): Repository<IndexTree> {
  const nodeRow = (sourceDocumentId: string) => (n: IndexTreeState["nodes"][number]) => ({
    id: n.id,
    sourceDocumentId,
    parentId: n.parentId,
    level: n.level,
    title: n.title,
    pageFrom: n.pageRange?.from ?? null,
    pageTo: n.pageRange?.to ?? null,
    order: n.order,
    ...refsToColumns(n.standardRefs),
  });
  return rootRepository<IndexTreeState, IndexTree>({
    db,
    name: "IndexTree",
    table: c.indexTrees,
    whereId: (id) => eq(c.indexTrees.sourceDocumentId, id),
    idOf: (r) => r.sourceDocumentId as string,
    toRow: (s) => ({ sourceDocumentId: s.sourceDocumentId, status: s.status, treeRevision: s.revision, proposal: s.proposal }),
    fromRow: (r, ch) => {
      const proposal = r.proposal as IndexTreeState["proposal"] | null;
      return {
        id: r.sourceDocumentId as string,
        sourceDocumentId: r.sourceDocumentId as string,
        status: r.status as IndexTreeState["status"],
        revision: r.treeRevision as number,
        // JSON round-trip turns dates into strings.
        proposal: proposal ? { ...proposal, at: new Date(proposal.at) } : null,
        nodes: (ch.nodes as Row[]).map((n) => ({
          id: n.id as string,
          parentId: (n.parentId as string) ?? null,
          level: n.level as IndexTreeState["nodes"][number]["level"],
          title: n.title as string,
          pageRange: n.pageFrom === null ? null : { from: n.pageFrom as number, to: n.pageTo as number },
          order: n.order as number,
          standardRefs: refsFromColumns(n),
        })),
        history: (ch.history as Row[]).map((h) => ({
          revision: h.treeRevision as number,
          kind: h.kind as IndexTreeState["history"][number]["kind"],
          by: actorRefOf(h.by as string),
          at: h.at as Date,
        })),
      };
    },
    restore: IndexTree.restore,
    children: [
      // Parents before children (self-referencing FK), so insert in depth order.
      {
        name: "nodes",
        table: c.indexNodes,
        whereParent: (id) => eq(c.indexNodes.sourceDocumentId, id),
        toRows: (s) => topoSort(s.nodes).map(nodeRow(s.sourceDocumentId)),
        orderBy: asc(c.indexNodes.order),
      },
      {
        name: "history",
        table: c.indexTreeHistory,
        whereParent: (id) => eq(c.indexTreeHistory.sourceDocumentId, id),
        toRows: (s) => s.history.map((h) => ({ sourceDocumentId: s.sourceDocumentId, treeRevision: h.revision, kind: h.kind, by: actorText(h.by), at: h.at })),
        orderBy: asc(c.indexTreeHistory.treeRevision),
      },
    ],
  });
}

function topoSort<N extends { id: string; parentId: string | null }>(nodes: N[]): N[] {
  const out: N[] = [];
  const placed = new Set<string>();
  let rest = [...nodes];
  while (rest.length > 0) {
    const ready = rest.filter((n) => n.parentId === null || placed.has(n.parentId) || !nodes.some((m) => m.id === n.parentId));
    if (ready.length === 0) return [...out, ...rest];
    for (const n of ready) placed.add(n.id);
    out.push(...ready);
    rest = rest.filter((n) => !placed.has(n.id));
  }
  return out;
}

export function uploadRepository(db: Db): UploadRepository {
  const base = rootRepository<UploadState, Upload>({
    db,
    name: "Upload",
    table: c.uploads,
    whereId: (id) => eq(c.uploads.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ pageRanges, uploadedBy, renderFailure, ...s }) => ({
      ...s,
      renderFailureReason: renderFailure?.reason ?? null,
      renderFailureRetryable: renderFailure?.retryable ?? null,
      renderFailureAt: renderFailure?.at ?? null,
      renderRetryAt: renderFailure?.retryAt ?? null,
      pageRangeFrom: pageRanges.map((p) => p.from),
      pageRangeTo: pageRanges.map((p) => p.to),
      uploadedBy: actorText(uploadedBy),
    }),
    fromRow: (r) => {
      const { pageRangeFrom, pageRangeTo, uploadedBy, renderFailureReason, renderFailureRetryable, renderFailureAt, renderRetryAt, revision: _rev, ...rest } = r;
      return {
        ...(rest as unknown as UploadState),
        renderFailure: renderFailureReason
          ? (compact({ reason: renderFailureReason, retryable: renderFailureRetryable, at: renderFailureAt, retryAt: renderRetryAt }) as UploadState["renderFailure"])
          : null,
        pageRanges: (pageRangeFrom as number[]).map((from, i) => ({ from, to: (pageRangeTo as number[])[i] as number })),
        uploadedBy: actorRefOf(uploadedBy as string),
      };
    },
    restore: Upload.restore,
  });
  const u = c.uploads;
  return {
    ...base,
    listByFile: (f) => base.findWhere(eq(u.sourceFileId, f)),
    listDueRenderRetryIds: async (now, limit) =>
      (
        await db
          .select({ id: u.id })
          .from(u)
          .where(and(eq(u.rendered, false), isNotNull(u.renderRetryAt), lte(u.renderRetryAt, now)))
          .orderBy(asc(u.renderRetryAt))
          .limit(limit)
      ).map((r) => r.id),
  };
}

export function pageRepository(db: Db): Repository<Page> {
  return rootRepository<PageState, Page>({
    db,
    name: "Page",
    table: c.pages,
    whereId: (id) => eq(c.pages.id, id),
    idOf: (r) => r.id as string,
    toRow: (s) => ({ ...s }),
    fromRow: ({ revision: _rev, ...r }) => r as unknown as PageState,
    restore: Page.restore,
  });
}

/** JSON columns come back with dates as strings; revive the ones the domain compares. */
const reviveProvenance = (ps: PageVersionState["provenance"]) => ps.map((p) => ({ ...p, at: new Date(p.at) }));

export function pageVersionRepository(db: Db): PageVersionRepository {
  const t = c.pageVersions;
  const base = rootRepository<PageVersionState, PageVersion>({
    db,
    name: "PageVersion",
    table: t,
    whereId: (id) => eq(t.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ failure, placement, ...s }) => ({
      ...s,
      failureStep: failure?.step ?? null,
      failureReason: failure?.reason ?? null,
      failureKind: failure?.kind ?? null,
      failureProviderMessage: failure?.providerMessage ?? null,
      failureAt: failure?.at ?? null,
      failureRetryAt: failure?.retryAt ?? null,
      placementStatus: placement.status,
      placementNodeIds: placement.nodeIds,
    }),
    fromRow: (r) => {
      const { failureStep, failureReason, failureKind, failureProviderMessage, failureAt, failureRetryAt, placementStatus, placementNodeIds, revision: _rev, ...rest } = r;
      const s = rest as unknown as PageVersionState;
      return {
        ...s,
        provenance: reviveProvenance(s.provenance),
        failure: failureStep
          ? (compact({ step: failureStep, reason: failureReason, kind: failureKind, providerMessage: failureProviderMessage, at: failureAt, retryAt: failureRetryAt }) as PageVersionState["failure"])
          : null,
        placement: { status: placementStatus as PageVersionState["placement"]["status"], nodeIds: placementNodeIds as string[] },
      };
    },
    restore: PageVersion.restore,
  });
  return {
    ...base,
    listByUpload: (id) => base.findWhere(eq(t.uploadId, id)),
    listDueRetryIds: async (now, limit) =>
      (
        await db
          .select({ id: t.id })
          .from(t)
          .where(and(eq(t.state, "failed"), isNotNull(t.failureRetryAt), lte(t.failureRetryAt, now)))
          .orderBy(asc(t.failureRetryAt))
          .limit(limit)
      ).map((r) => r.id),
    listCurrentBySource: async (id) => (await base.findWhere(and(eq(t.sourceDocumentId, id), ne(t.state, "superseded")))).sort((a, b) => a.id.localeCompare(b.id)),
    listNeighbours: async (pv, distance) => {
      const n = pv.printedPageNumber;
      if (n === null) return [];
      return base.findWhere(
        and(
          eq(t.sourceDocumentId, pv.sourceDocumentId),
          pv.editionLabel === null ? sql`${t.editionLabel} is null` : eq(t.editionLabel, pv.editionLabel),
          ne(t.state, "superseded"),
          ne(t.id, pv.id),
          isNotNull(t.printedPageNumber),
          sql`abs(${t.printedPageNumber} - ${n}) <= ${distance}`,
        ),
      );
    },
  };
}

export function sourcePipelineRepository(db: Db): Repository<SourcePipeline> {
  return rootRepository<SourcePipelineState, SourcePipeline>({
    db,
    name: "SourcePipeline",
    table: c.sourcePipelines,
    whereId: (id) => eq(c.sourcePipelines.sourceDocumentId, id),
    idOf: (r) => r.sourceDocumentId as string,
    toRow: (s) => ({ sourceDocumentId: s.id, consecutiveFailures: s.consecutiveFailures, pausedAt: s.paused?.at ?? null, pausedFailures: s.paused?.failures ?? null }),
    fromRow: (r) => ({
      id: r.sourceDocumentId as string,
      consecutiveFailures: r.consecutiveFailures as number,
      paused: r.pausedAt ? { at: r.pausedAt as Date, failures: r.pausedFailures as number } : null,
    }),
    restore: SourcePipeline.restore,
  });
}

