import { contentSchema as c } from "@slaag/db";
import { asc, desc, isNotNull } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { GenerationRunRepository, ProblemReportRepository, Repository, SpotCheckRepository } from "../../../application/ports/repositories.js";
import { GenerationRun, type GenerationRunState } from "../../../domain/questions/generation-run.js";
import { ProblemReport, type ProblemReportOutcome, type ProblemReportState } from "../../../domain/questions/problem-report.js";
import { ReviewBatch, type ReviewBatchState } from "../../../domain/questions/review-batch.js";
import { ReviewerMode, type ReviewerModeState } from "../../../domain/review/reviewer-mode.js";
import { SpotCheck, type SpotCheckState, SpotCheckTally, type SpotCheckTallyState } from "../../../domain/review/spot-check.js";
import type { ItemKind } from "../../../domain/review/versioned-item.js";
import { actorRefOf, actorText, and, compact, eq, rootRepository } from "./support.js";

type Row = Record<string, unknown>;

export function generationRunRepository(db: Db): GenerationRunRepository {
  const t = c.generationRuns;
  const base = rootRepository<GenerationRunState, GenerationRun>({
    db,
    name: "GenerationRun",
    table: t,
    whereId: (id) => eq(t.id, id),
    idOf: (r) => r.id as string,
    toRow: (s) => ({ ...s, startedBy: actorText(s.startedBy) }),
    fromRow: ({ revision: _r, ...r }) => ({ ...(r as unknown as GenerationRunState), startedBy: actorRefOf(r.startedBy as string) }),
    restore: GenerationRun.restore,
  });
  return {
    ...base,
    async latestCompletedAt() {
      const [row] = await db.select({ at: t.completedAt }).from(t).where(isNotNull(t.completedAt)).orderBy(desc(t.completedAt)).limit(1);
      return row?.at ?? undefined;
    },
  };
}

export function reviewBatchRepository(db: Db): Repository<ReviewBatch> {
  const q = c.reviewBatchQuestions;
  return rootRepository<ReviewBatchState, ReviewBatch>({
    db,
    name: "ReviewBatch",
    table: c.reviewBatches,
    whereId: (id) => eq(c.reviewBatches.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ questionIds: _q, sampleIds: _s, verdicts: _v, ...s }) => s,
    fromRow: ({ revision: _r, ...r }, ch) => {
      const rows = ch.questions as Row[];
      return {
        ...(r as unknown as Omit<ReviewBatchState, "questionIds" | "sampleIds" | "verdicts">),
        questionIds: rows.map((x) => x.questionId as string),
        sampleIds: rows.filter((x) => x.sampled).map((x) => x.questionId as string),
        verdicts: Object.fromEntries(rows.filter((x) => x.verdict).map((x) => [x.questionId, x.verdict])) as ReviewBatchState["verdicts"],
      };
    },
    restore: ReviewBatch.restore,
    children: [
      {
        name: "questions",
        table: q,
        whereParent: (id) => eq(q.batchId, id),
        orderBy: asc(q.ord),
        toRows: (s) => s.questionIds.map((questionId, ord) => ({ batchId: s.id, questionId, ord, sampled: s.sampleIds.includes(questionId), verdict: s.verdicts[questionId] ?? null })),
      },
    ],
  });
}

export function reviewerModeRepository(db: Db): Repository<ReviewerMode> {
  return rootRepository<ReviewerModeState, ReviewerMode>({
    db,
    name: "ReviewerMode",
    table: c.reviewerModes,
    whereId: (id) => eq(c.reviewerModes.id, id),
    idOf: (r) => r.id as string,
    toRow: (s) => ({
      id: s.id,
      scopeKind: s.scope.kind,
      scopeValue: s.scope.kind === "source_document" ? s.scope.sourceDocumentId : s.scope.subject,
      mode: s.mode,
      setBy: actorText(s.setBy),
      setAt: s.setAt,
    }),
    fromRow: (r) => ({
      id: r.id as string,
      scope: r.scopeKind === "source_document" ? { kind: "source_document", sourceDocumentId: r.scopeValue as string } : { kind: "subject", subject: r.scopeValue as string },
      mode: r.mode as ReviewerModeState["mode"],
      setBy: actorRefOf(r.setBy as string),
      setAt: r.setAt as Date,
    }),
    restore: ReviewerMode.restore,
  });
}

export function spotCheckRepository(db: Db): SpotCheckRepository {
  const t = c.spotChecks;
  const base = rootRepository<SpotCheckState, SpotCheck>({
    db,
    name: "SpotCheck",
    table: t,
    whereId: (id) => eq(t.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ result, ...s }) => ({
      ...s,
      verdict: result?.verdict ?? null,
      checkedBy: result ? actorText(result.by) : null,
      checkedAt: result?.at ?? null,
      errorType: result?.errorType ?? null,
    }),
    fromRow: (r) => {
      const { verdict, checkedBy, checkedAt, errorType, revision: _r, ...rest } = r;
      return {
        ...(rest as unknown as SpotCheckState),
        result: verdict
          ? ({ verdict, by: actorRefOf(checkedBy as string), at: checkedAt as Date, ...compact({ errorType }) } as SpotCheckState["result"])
          : null,
      };
    },
    restore: SpotCheck.restore,
  });
  return { ...base, findForItem: async (kind, id, version) => (await base.findWhere(and(eq(t.itemKind, kind), eq(t.itemId, id), eq(t.version, version))))[0] };
}

export function spotCheckTallyRepository(db: Db): Repository<SpotCheckTally> {
  const t = c.spotCheckTallies;
  const split = (id: string) => {
    const i = id.lastIndexOf(":");
    return { sourceDocumentId: id.slice(0, i), itemKind: id.slice(i + 1) };
  };
  return rootRepository<SpotCheckTallyState, SpotCheckTally>({
    db,
    name: "SpotCheckTally",
    table: t,
    whereId: (id) => {
      const k = split(id);
      return and(eq(t.sourceDocumentId, k.sourceDocumentId), eq(t.itemKind, k.itemKind));
    },
    idOf: (r) => `${r.sourceDocumentId}:${r.itemKind}`,
    toRow: (s) => ({
      sourceDocumentId: s.sourceDocumentId,
      itemKind: s.itemKind,
      lifetimePassed: s.lifetime.passed,
      lifetimeFailed: s.lifetime.failed,
      recent: s.recent,
      lastHealthyAt: s.lastHealthyAt,
      pausedBy: s.autoApprovalPaused?.by ?? null,
      pausedAt: s.autoApprovalPaused?.at ?? null,
    }),
    fromRow: (r) => ({
      id: `${r.sourceDocumentId}:${r.itemKind}`,
      sourceDocumentId: r.sourceDocumentId as string,
      itemKind: r.itemKind as ItemKind,
      lifetime: { passed: r.lifetimePassed as number, failed: r.lifetimeFailed as number },
      recent: r.recent as ("pass" | "fail")[],
      lastHealthyAt: (r.lastHealthyAt as Date | null) ?? null,
      autoApprovalPaused: r.pausedBy ? { by: r.pausedBy as "automatic" | "curator", at: r.pausedAt as Date } : null,
    }),
    restore: SpotCheckTally.restore,
  });
}

export function problemReportRepository(db: Db): ProblemReportRepository {
  const t = c.problemReports;
  const base = rootRepository<ProblemReportState, ProblemReport>({
    db,
    name: "ProblemReport",
    table: t,
    whereId: (id) => eq(t.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ resolution, reporter, ...s }) => ({
      ...s,
      reporterBrand: reporter.brand,
      reporterAccountId: reporter.accountId,
      reporterChildId: reporter.childId,
      reporterRole: reporter.role,
      resolvedBy: resolution ? actorText(resolution.by) : null,
      resolvedAt: resolution?.at ?? null,
      outcome: resolution?.outcome ?? null,
    }),
    fromRow: (r) => {
      const { resolvedBy, resolvedAt, outcome, revision: _r, reporterBrand, reporterAccountId, reporterChildId, reporterRole, ...rest } = r;
      return {
        ...(rest as unknown as Omit<ProblemReportState, "reporter" | "resolution">),
        reporter: { brand: reporterBrand as string, accountId: reporterAccountId as string, childId: (reporterChildId as string | null) ?? null, role: reporterRole as "parent" | "child" },
        resolution: resolvedBy ? { by: actorRefOf(resolvedBy as string), at: resolvedAt as Date, outcome: outcome as ProblemReportOutcome } : null,
      };
    },
    restore: ProblemReport.restore,
  });
  return {
    ...base,
    listOpenByQuestion: (id) => base.findWhere(and(eq(t.questionId, id), eq(t.status, "open"))),
    findByClientReportId: async (accountId, clientId) => (await base.findWhere(and(eq(t.reporterAccountId, accountId), eq(t.clientReportId, clientId))))[0],
  };
}
