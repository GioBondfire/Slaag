import type { InMemoryTables } from "../../../../shared/adapters/fakes/in-memory-tables.js";
import type { ActorRef } from "../../../../shared/kernel/actor.js";
import type { CatalogueQuestionRow } from "../../../application/ports/catalogue-projection.js";
import type { ContentReadModels, ReviewQueueRow, SourceFilter, WorkQueueRow } from "../../../application/ports/read-models.js";
import type { AiTaskState } from "../../../domain/ai-work/ai-task.js";
import type { FactCandidateState } from "../../../domain/ingestion/fact-candidate.js";
import type { SourcePipelineState } from "../../../domain/ingestion/source-pipeline.js";
import type { GenerationRunState } from "../../../domain/questions/generation-run.js";
import type { ProblemReportState } from "../../../domain/questions/problem-report.js";
import type { ReviewBatchState } from "../../../domain/questions/review-batch.js";
import type { SpotCheckState, SpotCheckTallyState } from "../../../domain/review/spot-check.js";
import type { ItemKind, VersionedItemState } from "../../../domain/review/versioned-item.js";
import type { BrandContentLicenceState } from "../../../domain/sources/brand-content-licence.js";
import type { PageVersionState } from "../../../domain/sources/page-version.js";
import type { SourceDocumentState } from "../../../domain/sources/source-document.js";
import type { UploadState } from "../../../domain/sources/upload.js";
import { InMemoryCatalogueReads } from "./in-memory-catalogue-reads.js";

const TABLE_OF: Record<ItemKind, string> = {
  fact_core: "facts",
  anchor: "anchors",
  link_set: "link_sets",
  question: "questions",
  exhibit_alternative: "exhibits",
};
const KIND_OF_QUEUE = { fact_cores: "fact_core", anchors: "anchor", link_sets: "link_set", questions: "question" } as const;

const who = (a: ActorRef) => (a.kind === "system" ? `system:${a.process}` : a.userId);

/**
 * In-memory read models over the fake tables: flat rows for back-office screens. They follow the
 * SQL read models' rules closely enough for use-case and query tests; cost and comparison figures
 * are simple sums.
 */
export function inMemoryReadModels(t: InMemoryTables): ContentReadModels {
  const rows = <S>(name: string): S[] => [...t.table<S>(name).values()].map((r) => r.state);
  const sources = (f: SourceFilter) =>
    rows<SourceDocumentState>("source_documents").filter((s) => (!f.sourceDocumentId || s.id === f.sourceDocumentId) && (!f.seriesId || s.seriesId === f.seriesId));
  const inFilter = (f: SourceFilter) => {
    const ids = new Set(sources(f).map((s) => s.id));
    return (sourceDocumentId: string | null) => sourceDocumentId !== null && ids.has(sourceDocumentId);
  };
  const pvs = () => rows<PageVersionState>("page_versions").filter((p) => p.state !== "superseded");
  const workRow = (p: PageVersionState, detail: string): WorkQueueRow => ({
    pageVersionId: p.id,
    sourceDocumentId: p.sourceDocumentId,
    uploadId: p.uploadId,
    printedPageNumber: p.printedPageNumber,
    detail,
  });
  const versioned = (kind: ItemKind) => rows<{ id: string; sourceDocumentId?: string; item: VersionedItemState<unknown> }>(TABLE_OF[kind]);

  return {
    pipeline: {
      async pipelineStatus(f) {
        const tasks = rows<AiTaskState>("ai_tasks");
        return sources(f).map((s) => {
          const mine = pvs().filter((p) => p.sourceDocumentId === s.id);
          const counts: Record<string, number> = {};
          for (const p of mine) counts[p.state] = (counts[p.state] ?? 0) + 1;
          return {
            sourceDocumentId: s.id,
            title: s.title,
            seriesId: s.seriesId,
            paused: t.table<SourcePipelineState>("source_pipelines").get(s.id)?.state.paused != null,
            countsByState: counts,
            failures: [
              ...rows<UploadState>("uploads")
                .filter((u) => u.sourceDocumentId === s.id && !u.rendered && u.renderFailure)
                .map((u) => ({
                  pageVersionId: null,
                  uploadId: u.id,
                  step: "render",
                  reason: u.renderFailure?.reason ?? "",
                  kind: "free",
                  attempts: u.renderAttempts,
                  retryable: u.renderFailure?.retryable ?? true,
                  retryAt: u.renderFailure?.retryAt ?? null,
                })),
              ...mine
                .filter((p) => p.state === "failed" && p.failure)
                .map((p) => ({
                  pageVersionId: p.id,
                  uploadId: p.uploadId,
                  step: p.failure?.step ?? "",
                  reason: p.failure?.reason ?? "",
                  kind: p.failure?.kind ?? "",
                  attempts: p.failure ? (p.attempts[p.failure.step] ?? 0) : 0,
                  retryable: true,
                  retryAt: p.failure?.retryAt ?? null,
                })),
            ],
            aiCostMicroUsd: tasks.filter((x) => x.subject.pageVersionId && mine.some((p) => p.id === x.subject.pageVersionId)).reduce((n, x) => n + x.costMicroUsd, 0),
          };
        });
      },
    },
    reviewQueues: {
      async queue(kind, f) {
        const ok = inFilter(f);
        const out: ReviewQueueRow[] = [];
        if (kind === "candidates") {
          for (const c of rows<FactCandidateState>("fact_candidates")) {
            if (c.status === "proposed" && c.review === "curator_queue" && ok(c.sourceDocumentId)) {
              out.push({ itemKind: "fact_candidate", itemId: c.id, version: null, sourceDocumentId: c.sourceDocumentId, summary: c.core.canonicalStatement, doubts: c.doubts, since: c.history.at(-1)?.at ?? new Date(0) });
            }
          }
        } else if (kind === "problem_reports") {
          for (const p of rows<ProblemReportState>("problem_reports")) {
            if (p.status === "open") out.push({ itemKind: "problem_report", itemId: p.id, version: p.questionVersion, sourceDocumentId: null, summary: p.reason, doubts: [], since: p.reportedAt });
          }
        } else if (kind === "spot_checks") {
          for (const s of rows<SpotCheckState>("spot_checks")) {
            if (!s.result && ok(s.sourceDocumentId)) out.push({ itemKind: "spot_check", itemId: s.id, version: s.version, sourceDocumentId: s.sourceDocumentId, summary: `${s.itemKind}:${s.itemId}`, doubts: [], since: s.drawnAt });
          }
        } else if (kind === "sampled_questions") {
          for (const b of rows<ReviewBatchState>("review_batches")) {
            if (b.status !== "open" || !ok(b.sourceDocumentId)) continue;
            for (const q of b.sampleIds) if (!b.verdicts[q]) out.push({ itemKind: "question", itemId: q, version: null, sourceDocumentId: b.sourceDocumentId, summary: b.id, doubts: [], since: b.openedAt });
          }
        } else {
          const itemKind = KIND_OF_QUEUE[kind];
          for (const s of versioned(itemKind)) {
            const v = s.item.versions.find((x) => x.state === "in_review" && x.queue === "curator_queue");
            if (!v) continue;
            out.push({ itemKind, itemId: s.id, version: v.number, sourceDocumentId: s.sourceDocumentId ?? null, summary: JSON.stringify(v.content).slice(0, 120), doubts: v.doubts ?? [], since: v.createdAt });
          }
        }
        return out.sort((a, b) => a.since.getTime() - b.since.getTime());
      },
    },
    workQueues: {
      async pageNumberQueue(f) {
        const ok = inFilter(f);
        return pvs().filter((p) => ok(p.sourceDocumentId) && p.printedPageNumber === null && p.transcription !== null).map((p) => workRow(p, "page_number_missing"));
      },
      async unplacedQueue(f) {
        const ok = inFilter(f);
        return pvs().filter((p) => ok(p.sourceDocumentId) && p.placement.status === "unplaced").map((p) => workRow(p, "unplaced"));
      },
      async rephotoQueue(f) {
        const ok = inFilter(f);
        return pvs().filter((p) => ok(p.sourceDocumentId) && p.state === "flagged_for_rephoto").map((p) => workRow(p, (p.quality && !p.quality.readable ? p.quality.reasons : []).join(", ")));
      },
    },
    coverage: {
      async coverage(f) {
        const questions = rows<CatalogueQuestionRow>("catalogue_questions");
        const anchors = rows<{ factId: string; sourceDocumentId: string; live: boolean }>("catalogue_anchors");
        return sources(f).map((s) => {
          const mine = pvs().filter((p) => p.sourceDocumentId === s.id);
          const liveFacts = new Set(anchors.filter((a) => a.live && a.sourceDocumentId === s.id).map((a) => a.factId));
          const liveQ = questions.filter((q) => q.live && q.sourceDocumentId === s.id);
          const factsWithQ = new Set(liveQ.flatMap((q) => q.factIds));
          return {
            sourceDocumentId: s.id,
            title: s.title,
            seriesId: s.seriesId,
            pagesUploaded: mine.length,
            pagesFlagged: mine.filter((p) => p.state === "flagged_for_rephoto").length,
            pagesExtracted: mine.filter((p) => ["extracted", "reconciled", "in_review", "resolved"].includes(p.state)).length,
            pagesUnplaced: mine.filter((p) => p.placement.status === "unplaced").length,
            factsApproved: liveFacts.size,
            questionsGenerated: questions.filter((q) => q.sourceDocumentId === s.id).length,
            questionsLive: liveQ.length,
            factsWithoutLiveQuestion: [...liveFacts].filter((x) => !factsWithQ.has(x)).length,
          };
        });
      },
    },
    spotChecks: {
      async errorRates(f) {
        const ok = inFilter(f);
        return rows<SpotCheckTallyState>("spot_check_tallies")
          .filter((x) => ok(x.sourceDocumentId))
          .map((x) => ({
            sourceDocumentId: x.sourceDocumentId,
            itemKind: x.itemKind,
            checks: x.recent.length,
            failed: x.recent.filter((v) => v === "fail").length,
            errorRate: x.recent.length === 0 ? 0 : x.recent.filter((v) => v === "fail").length / x.recent.length,
            autoApprovalPaused: x.autoApprovalPaused !== null,
          }));
      },
    },
    runLog: {
      async runs(f) {
        const ok = inFilter(f);
        return rows<GenerationRunState>("generation_runs")
          .filter((r) => Object.keys(r.perSource).some(ok) || (!f.seriesId && !f.sourceDocumentId))
          .map((r) => ({
            generationRunId: r.id,
            startedBy: who(r.startedBy),
            startedAt: r.startedAt,
            completedAt: r.completedAt,
            mode: r.mode,
            selection: r.selection,
            options: r.options,
            perSource: r.perSource,
            routes: r.routes,
            costMicroUsd: r.costMicroUsd,
          }));
      },
    },
    history: {
      async history(itemKind, itemId) {
        const s = t.table<{ item: VersionedItemState<unknown> }>(TABLE_OF[itemKind]).get(itemId)?.state;
        if (!s) return undefined;
        return {
          itemKind,
          itemId,
          versions: s.item.versions.map((v) => ({
            number: v.number,
            state: v.state,
            createdBy: who(v.createdBy),
            createdAt: v.createdAt,
            approval: v.approval ?? null,
            editImpact: v.editImpact ?? null,
            feedback: v.feedback ?? null,
          })),
          transitions: s.item.transitions.map((x) => ({ at: x.at, by: who(x.by), version: x.version, from: x.from, to: x.to, reason: x.reason ?? null })),
        };
      },
    },
    traceability: {
      async trace(questionId) {
        const q = t.table<{ item: VersionedItemState<{ anchorIds: string[] }> }>("questions").get(questionId)?.state;
        const content = q?.item.versions.at(-1)?.content;
        if (!content) return undefined;
        const anchors = [];
        for (const id of content.anchorIds) {
          const a = t.table<{ factId: string; sourceDocumentId: string; item: VersionedItemState<{ pageVersionIds: string[]; pageNumbers: number[] }> }>("anchors").get(id)?.state;
          const c = a?.item.versions.at(-1)?.content;
          if (!a || !c) continue;
          const uploads = c.pageVersionIds.flatMap((pv) => {
            const p = t.table<PageVersionState>("page_versions").get(pv)?.state;
            const u = p ? t.table<UploadState>("uploads").get(p.uploadId)?.state : undefined;
            return u ? [{ uploadId: u.id, sourceFileId: u.sourceFileId, checksum: u.checksum }] : [];
          });
          const doc = t.table<SourceDocumentState>("source_documents").get(a.sourceDocumentId)?.state;
          anchors.push({ anchorId: id, factId: a.factId, pageVersionIds: c.pageVersionIds, pageNumbers: c.pageNumbers, uploads, sourceDocument: { sourceDocumentId: a.sourceDocumentId, title: doc?.title ?? "" } });
        }
        return { questionId, anchors };
      },
    },
    brandContent: {
      async licensedSources(brandId) {
        return rows<BrandContentLicenceState>("brand_content_licences")
          .filter((l) => l.brandId === brandId && l.active)
          .flatMap((l) => {
            const s = t.table<SourceDocumentState>("source_documents").get(l.sourceDocumentId)?.state;
            return s ? [{ sourceDocumentId: s.id, title: s.title, type: s.type }] : [];
          });
      },
      async isLicensed(brandId, sourceDocumentId) {
        return t.table<BrandContentLicenceState>("brand_content_licences").get(`${brandId}:${sourceDocumentId}`)?.state.active ?? false;
      },
    },
    exhibits: {
      async needingAlternatives(f) {
        const ok = inFilter(f);
        const closed = new Set(rows<SourceDocumentState>("source_documents").filter((s) => s.openness === "closed").map((s) => s.id));
        return rows<{ id: string; sourceDocumentId: string; type: string; caption: string; linkedFactIds: string[]; item: VersionedItemState<unknown> }>("exhibits")
          .filter((e) => ok(e.sourceDocumentId) && closed.has(e.sourceDocumentId) && e.linkedFactIds.length > 0 && !e.item.versions.some((v) => v.state === "approved"))
          .map((e) => ({ exhibitId: e.id, sourceDocumentId: e.sourceDocumentId, type: e.type, caption: e.caption, linkedFactIds: e.linkedFactIds }));
      },
    },
    routePerformance: {
      async performance(taskKind) {
        const groups = new Map<string, { kind: AiTaskState["kind"]; route: NonNullable<AiTaskState["route"]>; role: "champion" | "shadow"; tasks: number; cost: number }>();
        for (const x of rows<AiTaskState>("ai_tasks")) {
          if (!x.route || (taskKind && x.kind !== taskKind)) continue;
          const key = `${x.kind}|${x.routeRole}|${x.route.provider}/${x.route.model}/${x.route.promptVersion}`;
          const g = groups.get(key) ?? { kind: x.kind, route: x.route, role: x.routeRole, tasks: 0, cost: 0 };
          g.tasks++;
          g.cost += x.costMicroUsd;
          groups.set(key, g);
        }
        return [...groups.values()].map((g) => ({ taskKind: g.kind, route: g.route, role: g.role, tasks: g.tasks, costMicroUsd: g.cost,
          spotCheckErrorRate: null, curatorEditRate: null, curatorRejectRate: null, problemReports: null, aiReviewerDoubtRate: null,
        }));
      },
    },
    catalogue: new InMemoryCatalogueReads(t),
  };
}
