import type { AiTask } from "../../domain/ai-work/ai-task.js";
import { ReconciliationOrder, type ShortlistEntry } from "../../domain/ingestion/reconciliation-order.js";
import { RetryPolicy } from "../../domain/ai-work/retry-policy.js";
import { SourcePipeline } from "../../domain/ingestion/source-pipeline.js";
import type { FailureKind, PageVersion, PipelineStep } from "../../domain/sources/page-version.js";
import { type Ctx, commit, type Deps } from "../deps.js";
import { queueAiTask } from "./ai-dispatch.js";
import { routeCandidateToGate1 } from "./review-routing.js";

type Queue = (t: AiTask) => void;

export async function pipelineOf(ctx: Ctx, sourceDocumentId: string): Promise<SourcePipeline> {
  return (await ctx.repos.content.sourcePipelines.find(sourceDocumentId)) ?? SourcePipeline.start(sourceDocumentId);
}

export async function isPaused(ctx: Ctx, sourceDocumentId: string): Promise<boolean> {
  return (await pipelineOf(ctx, sourceDocumentId)).paused;
}

async function uploadUrgency(ctx: Ctx, pv: PageVersion) {
  return (await ctx.repos.content.uploads.find(pv.uploadId))?.urgency ?? "batch";
}

/** SubmitPageReading: Rendered → Reading, with a PageReading task (urgency from the upload). */
export async function submitReading(ctx: Ctx, deps: Deps, pv: PageVersion, queue: Queue): Promise<boolean> {
  if (pv.pipelineState !== "rendered" || (await isPaused(ctx, pv.sourceDocumentId))) return false;
  const r = ctx.repos.content;
  const upload = await r.uploads.load(pv.uploadId);
  const source = await r.sourceDocuments.load(pv.sourceDocumentId);
  pv.startStep("read");
  await commit(ctx, r.pageVersions, pv);
  queue(
    await queueAiTask(ctx, deps, {
      kind: "page_reading",
      subject: { pageVersionId: pv.id },
      subjectKey: pv.id,
      attempt: pv.attemptsOf("read"),
      input: {
        pageVersionId: pv.id,
        file: { sourceFileId: upload.sourceFileId, checksum: upload.checksum },
        fileIndex: pv.snapshot().fileIndex,
        spreadHalf: pv.snapshot().spreadHalf,
        imageRef: pv.imageRef,
        language: source.language,
      },
      urgency: upload.urgency,
    }),
  );
  return true;
}

/** SubmitExtraction: Read → Extracting, with the neighbouring pages' transcripts as context. */
export async function submitExtraction(ctx: Ctx, deps: Deps, pv: PageVersion, queue: Queue): Promise<boolean> {
  if (pv.pipelineState !== "read" || (await isPaused(ctx, pv.sourceDocumentId))) return false;
  const r = ctx.repos.content;
  const source = await r.sourceDocuments.load(pv.sourceDocumentId);
  const neighbours = await r.pageVersions.listNeighbours(pv, 1);
  pv.startStep("extract");
  await commit(ctx, r.pageVersions, pv);
  queue(
    await queueAiTask(ctx, deps, {
      kind: "candidate_extraction",
      subject: { pageVersionId: pv.id },
      subjectKey: pv.id,
      attempt: pv.attemptsOf("extract"),
      input: {
        pageVersionId: pv.id,
        language: source.language,
        page: { pageNumber: pv.printedPageNumber, blocks: pv.transcription?.blocks ?? [] },
        neighbours: neighbours.map((n) => ({ pageVersionId: n.id, pageNumber: n.printedPageNumber, blocks: n.transcription?.blocks ?? [] })),
      },
      urgency: await uploadUrgency(ctx, pv),
    }),
  );
  return true;
}

/** Shortlist entries from anchors on this page version and the versions it superseded. */
async function oldPageAnchors(ctx: Ctx, pv: PageVersion): Promise<ShortlistEntry[]> {
  const r = ctx.repos.content;
  const pvIds = [pv.id];
  if (pv.pageId) {
    const page = await r.pages.find(pv.pageId);
    for (const id of page?.snapshot().versionIds ?? []) if (id !== pv.id) pvIds.push(id);
  }
  const entries: ShortlistEntry[] = [];
  for (const id of pvIds) {
    for (const a of await r.anchors.listByPageVersion(id)) {
      if (a.item.isRetired || !a.liveContent) continue;
      const fact = await r.facts.find(a.factId);
      const core = fact?.core;
      if (!fact || !core || fact.item.isRetired) continue;
      entries.push({ factId: fact.id, anchorId: a.id, statement: core.canonicalStatement, keyTerms: core.keyTerms });
    }
  }
  return entries;
}

/**
 * ProposeMatches: builds each candidate's shortlist (ReconciliationOrder) and submits one
 * MatchJudgement per page. With nothing to compare against, every candidate is proposed as new
 * without an AI call.
 */
export async function proposeMatches(ctx: Ctx, deps: Deps, pv: PageVersion, queue: Queue): Promise<"submitted" | "recorded" | "skipped"> {
  if (pv.pipelineState !== "extracted" || (await isPaused(ctx, pv.sourceDocumentId))) return "skipped";
  const r = ctx.repos.content;
  const candidates = (await r.factCandidates.listByPageVersion(pv.id)).filter((c) => !c.isResolved);
  const old = await oldPageAnchors(ctx, pv);
  const items = [];
  for (const c of candidates) {
    const nodeIds = c.anchor.standardRefs.map((s) => s.nodeId);
    const sameNode: ShortlistEntry[] = [];
    if (nodeIds.length > 0) {
      for (const a of await r.anchors.listByStandardNodes(nodeIds, c.language, c.subject)) {
        const fact = await r.facts.find(a.factId);
        const core = fact?.core;
        if (core && fact && !fact.item.isRetired && !sameNode.some((e) => e.factId === fact.id)) {
          sameNode.push({ factId: fact.id, statement: core.canonicalStatement, keyTerms: core.keyTerms });
        }
      }
    }
    const shortlist = ReconciliationOrder.shortlist({ keyTerms: c.core.keyTerms, statement: c.core.canonicalStatement }, old, sameNode);
    items.push({ candidateId: c.id, statement: c.core.canonicalStatement, keyTerms: c.core.keyTerms, shortlist });
  }
  if (items.every((i) => i.shortlist.length === 0)) {
    for (const c of candidates) {
      await routeCandidateToGate1(ctx, deps, c, { kind: "new_fact", reasoning: "empty_shortlist" }, pv.imageRef, queue);
    }
    pv.recordReconciliation(null, deps.clock.now());
    await commit(ctx, r.pageVersions, pv);
    return "recorded";
  }
  queue(
    await queueAiTask(ctx, deps, {
      kind: "match_judgement",
      subject: { pageVersionId: pv.id },
      subjectKey: pv.id,
      attempt: pv.attemptsOf("match") + 1,
      input: { pageVersionId: pv.id, candidates: items },
      urgency: await uploadUrgency(ctx, pv),
    }),
  );
  return "submitted";
}

/**
 * A failed pipeline step: the page version goes to Failed with the reason; the source's failure
 * count rises (pausing it past the threshold); RetryPolicy decides whether to retry automatically.
 * An automatic retry is scheduled after RetryPolicy's delay (`retryAt`); the worker's minute sweep
 * (`runDueRetries`) resubmits it once due and the source is not paused.
 */
export async function handleStepFailure(
  ctx: Ctx,
  deps: Deps,
  pv: PageVersion,
  step: PipelineStep,
  failure: { reason: string; kind: FailureKind; providerMessage?: string },
): Promise<"retry_scheduled" | "failed"> {
  const r = ctx.repos.content;
  pv.fail(step, failure.reason, failure.kind, deps.clock.now(), failure.providerMessage);
  const pipeline = await pipelineOf(ctx, pv.sourceDocumentId);
  pipeline.recordFailure(deps.clock.now());
  await commit(ctx, r.sourcePipelines, pipeline);
  const decision = RetryPolicy.decide(failure.kind, pv.attemptsOf(step));
  if (decision.retry) pv.scheduleRetry(new Date(deps.clock.now().getTime() + decision.delayMs));
  await commit(ctx, r.pageVersions, pv);
  return decision.retry ? "retry_scheduled" : "failed";
}

/** Runs a failed step again from the state it starts from (automatic retry, manual retry). */
export async function resubmitStep(ctx: Ctx, deps: Deps, pv: PageVersion, queue: Queue): Promise<PipelineStep> {
  const step = pv.prepareRetry();
  await commit(ctx, ctx.repos.content.pageVersions, pv);
  if (step === "read") await submitReading(ctx, deps, pv, queue);
  if (step === "extract") await submitExtraction(ctx, deps, pv, queue);
  if (step === "match") await proposeMatches(ctx, deps, pv, queue);
  return step;
}

export async function recordStepSuccess(ctx: Ctx, sourceDocumentId: string): Promise<void> {
  const pipeline = await pipelineOf(ctx, sourceDocumentId);
  if (pipeline.consecutiveFailures === 0 && (await ctx.repos.content.sourcePipelines.find(sourceDocumentId))) return;
  pipeline.recordSuccess();
  await commit(ctx, ctx.repos.content.sourcePipelines, pipeline);
}
