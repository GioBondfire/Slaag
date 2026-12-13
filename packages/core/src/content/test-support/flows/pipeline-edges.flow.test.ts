import { describe, expect, it, vi } from "vitest";
import { contentHarness, curator, system } from "../harness.js";
import { happyResponders, statementOf, textbookWithIndex, uploadPages } from "./flow-fixtures.js";

describe("ingestion edge cases", () => {
  it("registers the same file and checksum once (R25)", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    const first = await uploadPages(h, sourceDocumentId, "file_1", 1);
    const again = await h.content.registerUpload({ actor: curator, sourceDocumentId, sourceFileId: "file_1" });
    expect(again).toEqual({ uploadId: first.uploadId, created: false });
    expect(await h.repos().pageVersions.listCurrentBySource(sourceDocumentId)).toHaveLength(1);
  });

  it("flags a registered file whose bytes changed in Drive (R25), and never retries it", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    h.sources.add("file_1", 1);
    const { uploadId } = await h.content.registerUpload({ actor: curator, sourceDocumentId, sourceFileId: "file_1" });
    h.sources.add("file_1", 1, "changed"); // overwritten before rendering
    expect(await h.content.renderPages({ actor: curator, uploadId })).toEqual({ pageVersionIds: [], renderFailure: { reason: "error.upload.checksum_mismatch", retryable: false, at: h.clock.now() } });
    const status = await h.content.queries.pipelineStatus({ actor: curator, filter: { sourceDocumentId } });
    expect(status[0]?.failures).toEqual([{ pageVersionId: null, uploadId, step: "render", reason: "error.upload.checksum_mismatch", kind: "free", attempts: 1, retryable: false, retryAt: null }]);
    h.clock.advance(2 * 3_600_000);
    expect(await h.content.runDueRetries({ actor: system })).toEqual({ retried: 0, waitingOnPause: 0 });
    await expect(h.content.retryRender({ actor: curator, uploadId })).rejects.toThrow("error.upload.render_not_retryable");
    await expect(h.content.registerUpload({ actor: curator, sourceDocumentId, sourceFileId: "file_1" })).rejects.toThrow("error.upload.file_changed");
  });

  it("records a failed render on the upload and retries it after RetryPolicy's delay", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    h.sources.add("file_1", 2);
    const { uploadId } = await h.content.registerUpload({ actor: curator, sourceDocumentId, sourceFileId: "file_1" });
    h.sources.unavailableFor = 1; // Drive goes down for one fetch, after registration
    await h.settle();
    const upload = await h.repos().uploads.load(uploadId);
    expect(upload.rendered).toBe(false);
    expect(upload.renderAttempts).toBe(1);
    expect(upload.renderFailure).toEqual({ reason: "Drive unavailable", retryable: true, at: h.clock.now(), retryAt: new Date(h.clock.now().getTime() + 60_000) });
    const status = await h.content.queries.pipelineStatus({ actor: curator, filter: { sourceDocumentId } });
    expect(status[0]?.failures.map((f) => [f.step, f.pageVersionId])).toEqual([["render", null]]);

    h.clock.advance(59_000);
    expect(await h.content.runDueRetries({ actor: system })).toEqual({ retried: 0, waitingOnPause: 0 });
    h.clock.advance(1_000);
    expect(await h.content.runDueRetries({ actor: system })).toEqual({ retried: 1, waitingOnPause: 0 });
    await h.settle();
    const after = await h.content.queries.pipelineStatus({ actor: curator, filter: { sourceDocumentId } });
    expect(after[0]?.countsByState).toEqual({ in_review: 2 });
    expect(after[0]?.failures).toEqual([]);
  });

  it("after the automatic render retries run out, a curator's retry renders the upload", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    h.sources.add("file_1", 1);
    const { uploadId } = await h.content.registerUpload({ actor: curator, sourceDocumentId, sourceFileId: "file_1" });
    h.sources.unavailableFor = 99;
    await h.settle();
    for (const delay of [60_000, 600_000, 3_600_000]) {
      h.clock.advance(delay);
      expect(await h.content.runDueRetries({ actor: system })).toEqual({ retried: 1, waitingOnPause: 0 });
    }
    const exhausted = await h.repos().uploads.load(uploadId);
    expect(exhausted.renderAttempts).toBe(4);
    expect(exhausted.renderFailure?.retryAt).toBeUndefined(); // waits for a curator
    h.clock.advance(24 * 3_600_000);
    expect(await h.content.runDueRetries({ actor: system })).toEqual({ retried: 0, waitingOnPause: 0 });

    h.sources.unavailableFor = 0;
    expect((await h.content.retryRender({ actor: curator, uploadId })).pageVersionIds).toHaveLength(1);
    await h.settle();
    const status = await h.content.queries.pipelineStatus({ actor: curator, filter: { sourceDocumentId } });
    expect(status[0]?.countsByState).toEqual({ in_review: 1 });
  });

  it("re-uploading a page supersedes the old version and keeps the fact and anchor IDs", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    await uploadPages(h, sourceDocumentId, "file_1", 1);
    const [row] = await h.content.queries.reviewQueue({ actor: curator, kind: "candidates", filter: {} });
    const { factId, anchorId } = await h.content.approveCandidateAsNewFact({ actor: curator, candidateId: row?.itemId as string });

    await uploadPages(h, sourceDocumentId, "file_2", 1); // a correction is a new file (R25)
    const all = await h.repos().pageVersions.listByUpload((await h.repos().uploads.listByFile("file_1"))[0]?.id as string);
    expect(all[0]?.pipelineState).toBe("superseded");
    const [proposal] = await h.content.queries.reviewQueue({ actor: curator, kind: "candidates", filter: {} });
    const candidate = await h.repos().factCandidates.load(proposal?.itemId as string);
    expect(candidate.proposal).toMatchObject({ kind: "reanchor", factId, anchorId });

    const accepted = await h.content.acceptCandidateMatch({ actor: curator, candidateId: candidate.id });
    expect(accepted).toEqual({ factId, anchorId });
    const anchor = await h.repos().anchors.load(anchorId);
    expect(anchor.liveContent?.pageVersionIds).toEqual([candidate.pageVersionId]);
    expect(anchor.item.versions).toHaveLength(2);
  });

  it("retries a transient reading failure automatically, after RetryPolicy's delay", async () => {
    const responders = happyResponders();
    const ok = responders.page_reading;
    let calls = 0;
    responders.page_reading = (input, id) => (++calls === 1 ? { fail: "transient_ai", reason: "overloaded" } : (ok as NonNullable<typeof ok>)(input, id));
    const h = contentHarness(responders);
    const { sourceDocumentId } = await textbookWithIndex(h);
    await uploadPages(h, sourceDocumentId, "file_1", 1);
    const [failed] = await h.repos().pageVersions.listCurrentBySource(sourceDocumentId);
    expect(failed?.pipelineState).toBe("failed");
    expect(failed?.failure?.retryAt).toEqual(new Date(h.clock.now().getTime() + 60_000));

    h.clock.advance(59_000);
    expect(await h.content.runDueRetries({ actor: system })).toEqual({ retried: 0, waitingOnPause: 0 });
    h.clock.advance(1_000);
    expect(await h.content.runDueRetries({ actor: system })).toEqual({ retried: 1, waitingOnPause: 0 });
    await h.settle();
    const [pv] = await h.repos().pageVersions.listCurrentBySource(sourceDocumentId);
    expect(pv?.pipelineState).toBe("in_review");
    expect(pv?.attemptsOf("read")).toBe(2);
    expect(pv?.failure).toBeNull();
  });

  it("holds due retries while the source is paused, and runs them once it is resumed", async () => {
    const responders = happyResponders();
    const ok = responders.page_reading;
    const failedOnce = new Set<number>();
    responders.page_reading = (input, id) =>
      failedOnce.has(input.fileIndex) ? (ok as NonNullable<typeof ok>)(input, id) : (failedOnce.add(input.fileIndex), { fail: "transient_ai", reason: "overloaded" });
    const h = contentHarness(responders);
    const { sourceDocumentId } = await textbookWithIndex(h);
    await uploadPages(h, sourceDocumentId, "file_1", 5); // 5 failures in a row pause the source
    const status = await h.content.queries.pipelineStatus({ actor: curator, filter: { sourceDocumentId } });
    expect(status[0]?.paused).toBe(true);

    h.clock.advance(60_000);
    expect(await h.content.runDueRetries({ actor: system })).toEqual({ retried: 0, waitingOnPause: 5 });
    await h.content.resumeSourcePipeline({ actor: curator, sourceDocumentId });
    expect(await h.content.runDueRetries({ actor: system })).toEqual({ retried: 5, waitingOnPause: 0 });
    await h.settle();
    const after = await h.content.queries.pipelineStatus({ actor: curator, filter: { sourceDocumentId } });
    expect(after[0]?.countsByState).toEqual({ in_review: 5 });
  });

  it("collecting AI results with nothing outstanding does not ask the provider", async () => {
    const h = contentHarness(happyResponders());
    const collect = vi.spyOn(h.ai, "collect");
    expect(await h.content.collectAiResults({ actor: system })).toEqual({ collected: 0, recorded: 0, failedToRecord: [] });
    expect(collect).not.toHaveBeenCalled();
    const { sourceDocumentId } = await textbookWithIndex(h); // submits an index proposal
    await h.content.uploadTableOfContents({ actor: curator, sourceDocumentId, sourceFileId: "toc2", revision: "r2" });
    await h.content.collectAiResults({ actor: system });
    expect(collect).toHaveBeenCalled();
  });

  it("a manual retry replaces a scheduled one", async () => {
    const responders = happyResponders();
    const ok = responders.page_reading;
    responders.page_reading = () => ({ fail: "transient_ai", reason: "overloaded" });
    const h = contentHarness(responders);
    const { sourceDocumentId } = await textbookWithIndex(h);
    await uploadPages(h, sourceDocumentId, "file_1", 1);
    const [pv] = await h.repos().pageVersions.listCurrentBySource(sourceDocumentId);
    expect(pv?.failure?.retryAt).toBeDefined();
    h.ai.responders = { ...responders, page_reading: ok };
    await h.content.retryFailedStep({ actor: curator, pageVersionIds: [pv?.id as string], confirm: true });
    await h.settle();
    h.clock.advance(60_000);
    expect(await h.content.runDueRetries({ actor: system })).toEqual({ retried: 0, waitingOnPause: 0 });
    expect((await h.repos().pageVersions.load(pv?.id as string)).pipelineState).toBe("in_review");
  });

  it("stops on bad AI output, then retries by hand after showing the cost", async () => {
    const responders = happyResponders();
    const ok = responders.page_reading;
    responders.page_reading = () => ({ fail: "charged_ai", reason: "output did not match the schema" });
    const h = contentHarness(responders);
    const { sourceDocumentId } = await textbookWithIndex(h);
    await uploadPages(h, sourceDocumentId, "file_1", 1);
    const [pv] = await h.repos().pageVersions.listCurrentBySource(sourceDocumentId);
    expect(pv?.pipelineState).toBe("failed");
    const status = await h.content.queries.pipelineStatus({ actor: curator, filter: { sourceDocumentId } });
    expect(status[0]?.failures[0]?.reason).toBe("output did not match the schema");

    const estimate = await h.content.retryFailedStep({ actor: curator, pageVersionIds: [pv?.id as string], confirm: false });
    expect(estimate).toEqual({ estimatedCostMicroUsd: 1_000, retried: [] });
    responders.page_reading = ok;
    h.ai.responders = responders;
    await h.content.retryFailedStep({ actor: curator, pageVersionIds: [pv?.id as string], confirm: true });
    await h.settle();
    expect((await h.repos().pageVersions.load(pv?.id as string)).pipelineState).toBe("in_review");
  });

  it("flags unreadable pages for re-photographing", async () => {
    const responders = happyResponders();
    const ok = responders.page_reading as NonNullable<typeof responders.page_reading>;
    responders.page_reading = (input, id) => {
      const out = ok(input, id);
      return "fail" in out ? out : { ...out, quality: { legibility: 0.3, issues: [{ kind: "blur", severe: true }] } };
    };
    const h = contentHarness(responders);
    const { sourceDocumentId } = await textbookWithIndex(h);
    await uploadPages(h, sourceDocumentId, "file_1", 1);
    const queue = await h.content.queries.workQueue({ actor: curator, queue: "rephoto", filter: { sourceDocumentId } });
    expect(queue).toHaveLength(1);
    expect(queue[0]?.detail).toContain("blur");
  });

  it("records a result delivered twice only once", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    const ack = h.ai.acknowledge.bind(h.ai);
    let dropAcks = true;
    h.ai.acknowledge = async (ids) => (dropAcks ? undefined : ack(ids));
    h.sources.add("file_1", 1);
    await h.content.registerUpload({ actor: curator, sourceDocumentId, sourceFileId: "file_1" });
    for (let i = 0; i < 10; i++) {
      await h.drainEvents();
      await h.content.collectAiResults({ actor: system });
    }
    dropAcks = false;
    await h.settle();
    const candidates = await h.repos().factCandidates.listByPageVersion((await h.repos().pageVersions.listCurrentBySource(sourceDocumentId))[0]?.id as string);
    expect(candidates.map((c) => c.core.canonicalStatement)).toEqual([statementOf(1)]);
  });

  it("never submits AI work for a transaction that rolled back", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    await uploadPages(h, sourceDocumentId, "file_1", 1);
    const [pv] = await h.repos().pageVersions.listCurrentBySource(sourceDocumentId);
    const before = h.ai.submitted.length;
    await expect(h.content.reextractPages({ actor: curator, pageVersionIds: [pv?.id as string, "pv_missing"], confirm: true })).rejects.toThrow();
    expect(h.ai.submitted.length).toBe(before);
    expect((await h.repos().pageVersions.load(pv?.id as string)).pipelineState).toBe("in_review");
  });
});

describe("lineage", () => {
  it("merging facts re-points their questions and records where they went", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h, "ai_review");
    await uploadPages(h, sourceDocumentId, "file_1", 2);
    await h.content.startGenerationRun({
      actor: curator,
      selection: { kind: "ready_for_questions", sourceDocumentIds: [sourceDocumentId] },
      options: { countOverrides: {}, types: ["define_term"], basis: "paraphrase" },
    });
    await h.settle();
    const factIds = [...new Set((await h.repos().anchors.listBySource(sourceDocumentId)).map((a) => a.factId))];
    expect(factIds).toHaveLength(2);

    const { factId } = await h.content.mergeFacts({
      actor: curator,
      factIds,
      core: { canonicalStatement: "Saamgevoegde feit.", paraphrases: ["Een feit."], factType: "definition", keyTerms: ["saam"] },
      editImpact: "material",
    });
    await h.settle();
    expect(await h.content.catalogue.lineage(factIds)).toEqual(factIds.map((f) => ({ factId: f, mergedInto: factId, splitInto: [] })));
    const bundle = await h.content.catalogue.sessionBundle("brand_1", sourceDocumentId, [factId], {});
    expect(bundle.length).toBe(2);
    expect(bundle.every((q) => q.factIds.includes(factId))).toBe(true);
    expect(await h.content.catalogue.sessionBundle("brand_1", sourceDocumentId, factIds, {})).toEqual([]);
  });

  it("a minor merge keeps its questions live in the same transaction (R6)", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h, "ai_review");
    await uploadPages(h, sourceDocumentId, "file_1", 2);
    await h.content.startGenerationRun({
      actor: curator,
      selection: { kind: "ready_for_questions", sourceDocumentIds: [sourceDocumentId] },
      options: { countOverrides: {}, types: ["define_term"], basis: "paraphrase" },
    });
    await h.settle();
    const factIds = [...new Set((await h.repos().anchors.listBySource(sourceDocumentId)).map((a) => a.factId))];
    const { factId } = await h.content.mergeFacts({
      actor: curator,
      factIds,
      core: { canonicalStatement: "Saamgevoegde feit.", paraphrases: ["Een feit."], factType: "definition", keyTerms: ["saam"] },
      editImpact: "minor",
    });
    // No settle: no handler or AI review is needed for the questions to stay live.
    const bundle = await h.content.catalogue.sessionBundle("brand_1", sourceDocumentId, [factId], {});
    expect(bundle.length).toBe(2);
    expect(bundle.every((q) => q.factIds.includes(factId))).toBe(true);
  });
});
