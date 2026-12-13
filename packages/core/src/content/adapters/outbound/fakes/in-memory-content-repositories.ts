import { InMemoryAggregateTable, type InMemoryTables, type Persistable } from "../../../../shared/adapters/fakes/in-memory-tables.js";
import type { ContentRepositories, Repository } from "../../../application/ports/repositories.js";
import { Exhibit } from "../../../domain/facts/exhibit.js";
import { Fact } from "../../../domain/facts/fact.js";
import { FactLinkSet } from "../../../domain/facts/fact-link-set.js";
import { SourceAnchor } from "../../../domain/facts/source-anchor.js";
import { AiRoutingTable } from "../../../domain/ai-work/ai-routing-table.js";
import { AiTask } from "../../../domain/ai-work/ai-task.js";
import { FactCandidate } from "../../../domain/ingestion/fact-candidate.js";
import { SourcePipeline } from "../../../domain/ingestion/source-pipeline.js";
import { GenerationRun } from "../../../domain/questions/generation-run.js";
import { Question } from "../../../domain/questions/question.js";
import { ProblemReport } from "../../../domain/questions/problem-report.js";
import { ReviewBatch } from "../../../domain/questions/review-batch.js";
import { ReviewerMode } from "../../../domain/review/reviewer-mode.js";
import { SpotCheck, SpotCheckTally } from "../../../domain/review/spot-check.js";
import type { VersionedItemState } from "../../../domain/review/versioned-item.js";
import { BrandContentLicence } from "../../../domain/sources/brand-content-licence.js";
import { IndexTree } from "../../../domain/sources/index-tree.js";
import { Page } from "../../../domain/sources/page.js";
import { PageVersion } from "../../../domain/sources/page-version.js";
import { Series } from "../../../domain/sources/series.js";
import { SourceDocument } from "../../../domain/sources/source-document.js";
import { Upload } from "../../../domain/sources/upload.js";
import { Standard } from "../../../domain/standards/standard.js";
import { StandardNode } from "../../../domain/standards/standard-node.js";
import { StandardNodeCandidate } from "../../../domain/standards/standard-node-candidate.js";
import { InMemoryCatalogueProjection } from "./in-memory-catalogue-projection.js";

type Restore<S, A> = (s: S, revision: number) => A;

function table<S extends { id: string }, A extends Persistable<S>>(t: InMemoryTables, name: string, restore: Restore<S, A>) {
  return new InMemoryAggregateTable<S, A>(t, name, restore);
}

/** Plain repository over a table (find / load / save). */
function repo<S extends { id: string }, A extends Persistable<S>>(tbl: InMemoryAggregateTable<S, A>): Repository<A> {
  return { find: (id) => tbl.find(id), load: (id) => tbl.load(id), save: (a) => tbl.save(a) };
}

/** Every version's content (live, drafts and history) of a versioned item. */
const contents = <T>(item: VersionedItemState<T>): T[] => item.versions.map((v) => v.content);
const latest = <T>(item: VersionedItemState<T>): T | undefined => item.versions.at(-1)?.content;


/**
 * In-memory implementations of every Content repository (plus the live catalogue projection),
 * bound to one set of in-memory tables. Used by unit tests and the end-to-end flow test; the
 * Drizzle repositories in packages/db implement the same ports and pass the same contract tests.
 */
export function inMemoryContentRepositories(t: InMemoryTables): ContentRepositories {
  const series = table(t, "series", Series.restore);
  const uploads = table(t, "uploads", Upload.restore);
  const pageVersions = table(t, "page_versions", PageVersion.restore);
  const candidates = table(t, "fact_candidates", FactCandidate.restore);
  const facts = table(t, "facts", Fact.restore);
  const anchors = table(t, "anchors", SourceAnchor.restore);
  const linkSets = table(t, "link_sets", FactLinkSet.restore);
  const exhibits = table(t, "exhibits", Exhibit.restore);
  const questions = table(t, "questions", Question.restore);
  const runs = table(t, "generation_runs", GenerationRun.restore);
  const reports = table(t, "problem_reports", ProblemReport.restore);
  const stdNodes = table(t, "standard_nodes", StandardNode.restore);
  const stdCandidates = table(t, "standard_node_candidates", StandardNodeCandidate.restore);
  const aiTasks = table(t, "ai_tasks", AiTask.restore);
  const spotChecks = table(t, "spot_checks", SpotCheck.restore);

  return {
    series: { ...repo(series), findByName: async (name) => (await series.filter((s) => s.name.toLowerCase() === name.toLowerCase()))[0] },
    sourceDocuments: repo(table(t, "source_documents", SourceDocument.restore)),
    indexTrees: repo(table(t, "index_trees", IndexTree.restore)),
    uploads: {
      ...repo(uploads),
      listByFile: (f) => uploads.filter((u) => u.sourceFileId === f),
      listDueRenderRetryIds: async (now, limit) =>
        (await uploads.filter((u) => !u.rendered && u.renderFailure?.retryAt !== undefined && u.renderFailure.retryAt.getTime() <= now.getTime()))
          .sort((a, b) => (a.renderFailure?.retryAt?.getTime() ?? 0) - (b.renderFailure?.retryAt?.getTime() ?? 0))
          .slice(0, limit)
          .map((u) => u.id),
    },
    pages: repo(table(t, "pages", Page.restore)),
    pageVersions: {
      ...repo(pageVersions),
      listByUpload: (id) => pageVersions.filter((p) => p.uploadId === id),
      listDueRetryIds: async (now, limit) =>
        (await pageVersions.filter((p) => p.state === "failed" && p.failure?.retryAt !== undefined && p.failure.retryAt.getTime() <= now.getTime()))
          .sort((a, b) => (a.failure?.retryAt?.getTime() ?? 0) - (b.failure?.retryAt?.getTime() ?? 0))
          .slice(0, limit)
          .map((p) => p.id),
      listCurrentBySource: async (id) => (await pageVersions.filter((p) => p.sourceDocumentId === id && p.state !== "superseded")).sort((a, b) => a.id.localeCompare(b.id)),
      listNeighbours: async (pv, distance) => {
        const n = pv.printedPageNumber;
        if (n === null) return [];
        return pageVersions.filter(
          (p) =>
            p.id !== pv.id &&
            p.sourceDocumentId === pv.sourceDocumentId &&
            p.editionLabel === pv.editionLabel &&
            p.state !== "superseded" &&
            p.printedPageNumber !== null &&
            Math.abs(p.printedPageNumber - n) <= distance,
        );
      },
    },
    sourcePipelines: repo(table(t, "source_pipelines", SourcePipeline.restore)),
    brandLicences: repo(table(t, "brand_content_licences", BrandContentLicence.restore)),
    standards: repo(table(t, "standards", Standard.restore)),
    standardNodes: { ...repo(stdNodes), listByStandard: (id) => stdNodes.filter((n) => n.standardId === id) },
    standardNodeCandidates: { ...repo(stdCandidates), listBySourceDocument: (id) => stdCandidates.filter((c) => c.sourceDocumentId === id) },
    factCandidates: { ...repo(candidates), listByPageVersion: (id) => candidates.filter((c) => c.pageVersionId === id) },
    aiTasks: {
      ...repo(aiTasks),
      listUnrecorded: async (limit) => (await aiTasks.filter((a) => a.status === "done" || a.status === "failed")).slice(0, limit),
      listQueued: async (limit) => (await aiTasks.filter((a) => a.status === "queued")).slice(0, limit),
      hasOutstanding: async () => (await aiTasks.filter((a) => ["queued", "submitted", "done", "failed"].includes(a.status))).length > 0,
    },
    aiRoutingTable: repo(table(t, "ai_routing_table", AiRoutingTable.restore)),
    facts: { ...repo(facts), listByIds: (ids) => facts.filter((f) => ids.includes(f.id)) },
    anchors: {
      ...repo(anchors),
      listByFact: (id) => anchors.filter((a) => a.factId === id),
      listByPageVersion: (id) => anchors.filter((a) => contents(a.item).some((c) => c.pageVersionIds.includes(id))),
      listBySource: (id) => anchors.filter((a) => a.sourceDocumentId === id),
      listByStandardNodes: async (nodeIds, language, subject) => {
        const factsOk = new Set((await facts.filter((f) => f.language === language && f.subject === subject)).map((f) => f.id));
        return anchors.filter((a) => factsOk.has(a.factId) && contents(a.item).some((c) => c.standardRefs.some((s) => nodeIds.includes(s.nodeId))));
      },
    },
    linkSets: {
      ...repo(linkSets),
      listPointingAt: (ids) => linkSets.filter((s) => !ids.includes(s.id) && contents(s.item).some((links) => links.some((l) => ids.includes(l.targetFactId)))),
    },
    exhibits: {
      ...repo(exhibits),
      listByPageVersion: (id) => exhibits.filter((e) => e.pageVersionId === id),
      listBySource: (id) => exhibits.filter((e) => e.sourceDocumentId === id),
      listByFact: (id) => exhibits.filter((e) => e.linkedFactIds.includes(id)),
    },
    questions: {
      ...repo(questions),
      listByFact: (id) => questions.filter((q) => latest(q.item)?.factIds.includes(id) ?? false),
      listByAnchor: (id) => questions.filter((q) => latest(q.item)?.anchorIds.includes(id) ?? false),
      listByGenerationRun: (id) => questions.filter((q) => q.generationRunId === id),
      listByExhibit: (id) => questions.filter((q) => latest(q.item)?.exhibitId === id),
    },
    generationRuns: {
      ...repo(runs),
      latestCompletedAt: async () =>
        runs
          .states()
          .map((s) => s.completedAt)
          .filter((d): d is Date => d !== null)
          .sort((a, b) => b.getTime() - a.getTime())[0],
    },
    reviewBatches: repo(table(t, "review_batches", ReviewBatch.restore)),
    reviewerModes: repo(table(t, "reviewer_modes", ReviewerMode.restore)),
    spotChecks: {
      ...repo(spotChecks),
      findForItem: async (kind, id, version) => (await spotChecks.filter((s) => s.itemKind === kind && s.itemId === id && s.version === version))[0],
    },
    spotCheckTallies: repo(table(t, "spot_check_tallies", SpotCheckTally.restore)),
    problemReports: {
      ...repo(reports),
      listOpenByQuestion: (id) => reports.filter((p) => p.questionId === id && p.status === "open"),
      findByClientReportId: async (accountId, clientId) => (await reports.filter((p) => p.reporter.accountId === accountId && p.clientReportId === clientId))[0],
    },
    catalogue: new InMemoryCatalogueProjection(t),
  };
}
