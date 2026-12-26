import type { Actor } from "../../../shared/kernel/actor.js";
import { describe, expect, it } from "vitest";
import { contentCatalogue } from "../../public/content-catalogue.js";
import { contentHarness, curator, child, parent } from "../harness.js";
import { happyResponders, statementOf, textbookWithIndex, uploadPages } from "./flow-fixtures.js";

describe("upload → Gate 1 → generation → Gate 2 → live catalogue (curator review)", () => {
  it("takes a textbook from upload to questions Prep can use", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId, topicNodeId } = await textbookWithIndex(h);
    await uploadPages(h, sourceDocumentId, "file_1", 2);

    // Every page read, extracted, matched (nothing to compare against) and placed.
    const pvs = await h.repos().pageVersions.listCurrentBySource(sourceDocumentId);
    expect(pvs.map((p) => p.pipelineState)).toEqual(["in_review", "in_review"]);
    expect(pvs.map((p) => p.printedPageNumber)).toEqual([1, 2]);
    expect(pvs.every((p) => p.placement.status === "placed")).toBe(true);
    expect(h.ai.submitted.map((s) => s.task.kind).filter((k) => k === "match_judgement")).toHaveLength(0);

    // Gate 1: the curator approves both candidates as new facts.
    const queue = await h.content.queries.reviewQueue({ actor: curator, kind: "candidates", filter: { sourceDocumentId } });
    expect(queue.map((r) => r.summary).sort()).toEqual([statementOf(1), statementOf(2)]);
    for (const row of queue) await h.content.approveCandidateAsNewFact({ actor: curator, candidateId: row.itemId });
    await h.settle();
    expect((await h.repos().pageVersions.listCurrentBySource(sourceDocumentId)).map((p) => p.pipelineState)).toEqual(["resolved", "resolved"]);
    const anchors = await h.repos().anchors.listBySource(sourceDocumentId);
    expect(anchors.map((a) => a.liveContent?.indexNodeId)).toEqual([topicNodeId, topicNodeId]);

    // Generation: one question of each kind per fact.
    const preview = await h.content.previewGeneration({
      actor: curator,
      selection: { kind: "ready_for_questions", sourceDocumentIds: [sourceDocumentId] },
      options: { countOverrides: {}, types: ["multiple_choice", "define_term"], basis: "verbatim" },
    });
    expect(preview.units).toHaveLength(2);
    expect(preview.units.every((u) => u.basis === "paraphrase")).toBe(true); // closed source
    const { generationRunId } = await h.content.startGenerationRun({
      actor: curator,
      selection: { kind: "ready_for_questions", sourceDocumentIds: [sourceDocumentId] },
      options: { countOverrides: {}, types: ["multiple_choice", "define_term"], basis: "paraphrase" },
    });
    await h.settle();
    const run = await h.repos().generationRuns.load(generationRunId);
    expect(run.status).toBe("completed");
    expect(run.perSource[sourceDocumentId]?.created).toBe(4);

    // Gate 2: mechanical questions go to a review batch; written ones to the curator queue.
    const batch = await h.repos().reviewBatches.load(`batch_${generationRunId}_${sourceDocumentId}`);
    expect(batch.sampleIds).toHaveLength(2);
    for (const q of batch.sampleIds) await h.content.reviewSampledQuestion({ actor: curator, reviewBatchId: batch.id, questionId: q, verdict: "pass" });
    const written = await h.content.queries.reviewQueue({ actor: curator, kind: "questions", filter: {} });
    expect(written).toHaveLength(2);
    for (const row of written) {
      await h.content.reviewItemVersion({ actor: curator, itemKind: "question", itemId: row.itemId, version: row.version ?? 1, decision: { verdict: "approve" } });
    }
    await h.settle();

    // Prep's view through the published interface.
    const catalogue = contentCatalogue(h.content);
    const resolution = await catalogue.resolveScope("brand_1", { sourceDocumentId, kind: "index_nodes", nodeIds: [topicNodeId, "node_missing"] });
    expect(resolution).toMatchObject({ status: "partial", coveredParts: [{ kind: "index_node", nodeId: topicNodeId }], missingParts: [{ kind: "index_node", nodeId: "node_missing" }] });
    const facts = resolution.facts;
    expect(facts).toHaveLength(2);
    expect(facts[0]?.effectiveImportance.tier).toBe("core");
    const bundle = await catalogue.sessionBundle("brand_1", sourceDocumentId, facts.map((f) => f.factId));
    expect(bundle).toHaveLength(4);
    expect(bundle.every((q) => q.exhibitUrl === null)).toBe(true);
    expect(await catalogue.resolveScope("brand_2", { sourceDocumentId, kind: "index_nodes", nodeIds: [topicNodeId] })).toMatchObject({ status: "unavailable", reason: "not_licensed", facts: [] });

    const reported = bundle[0]?.questionId as string;
    // A parent and a child each report only within their own account (I23): never about or as another child.
    const about = (actor: Actor, childId: string | null) =>
      catalogue.reportProblem(actor, { childId, servedIn: "ses_1", questionId: reported, version: 1, clientReportId: "cr_x", reason: "x" });
    await expect(about(parent("p1"), "child_p2")).rejects.toThrow("error.auth.not_your_child");
    await expect(about(child("p1"), "child_p2")).rejects.toThrow("error.auth.child_only");
    await expect(about(curator, null)).rejects.toThrow("error.auth.customer_only");
    expect(await h.repos().problemReports.listOpenByQuestion(reported)).toEqual([]);

    // Three problem reports hold the question in the same transaction.
    const report = (u: string, clientReportId = `cr_${u}`) =>
      catalogue.reportProblem(parent(u), { childId: null, servedIn: "ses_1", questionId: reported, version: 1, clientReportId, reason: "Die antwoord is verkeerd" });
    const first = await report("p1");
    await report("p1", "cr_p1"); // a retry: ignored
    await report("p1", "cr_p1b"); // a second open report from the same account: ignored
    expect((await about(child("p1"), null)).reportId).toBe(first.reportId); // the child belongs to the same account
    await report("p2");
    expect((await catalogue.sessionBundle("brand_1", sourceDocumentId, facts.map((f) => f.factId))).map((q) => q.questionId)).toContain(reported);
    await report("p3"); // the third different account
    const after = await catalogue.sessionBundle("brand_1", sourceDocumentId, facts.map((f) => f.factId));
    expect(after.map((q) => q.questionId)).not.toContain(reported);

    // Traceability: question → anchor → page version → upload.
    const trace = await h.content.queries.traceability({ actor: curator, questionId: reported });
    expect(trace?.anchors[0]?.uploads[0]?.sourceFileId).toBe("file_1");
  });
});

describe("AI review mode", () => {
  it("auto-approves candidates and questions the independent check is confident about", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h, "ai_review");
    await uploadPages(h, sourceDocumentId, "file_1", 3);
    const facts = new Set((await h.repos().anchors.listBySource(sourceDocumentId)).map((a) => a.factId));
    expect(facts.size).toBe(3);
    const fact = await h.repos().facts.load([...facts][0] as string);
    expect(fact.item.liveVersion?.approval).toBe("ai_review");

    await h.content.startGenerationRun({
      actor: curator,
      selection: { kind: "ready_for_questions", sourceDocumentIds: [sourceDocumentId] },
      options: { countOverrides: {}, types: ["multiple_choice"], basis: "paraphrase" },
    });
    await h.settle();
    const live = await h.content.catalogue.sessionBundle("brand_1", sourceDocumentId, [...facts], {});
    expect(live.length).toBeGreaterThanOrEqual(3);
  });

  it("sends doubtful items to the curator queue with the doubts", async () => {
    const responders = happyResponders();
    responders.ai_review = () => ({ verdict: "doubtful", reasons: ["statement does not match the page"] });
    const h = contentHarness(responders);
    const { sourceDocumentId } = await textbookWithIndex(h, "ai_review");
    await uploadPages(h, sourceDocumentId, "file_1", 1);
    const queue = await h.content.queries.reviewQueue({ actor: curator, kind: "candidates", filter: { sourceDocumentId } });
    expect(queue).toHaveLength(1);
    expect(queue[0]?.doubts).toEqual(["statement does not match the page"]);
  });
});
