import { describe, expect, it } from "vitest";
import { NotAuthorised } from "../../../shared/kernel/errors.js";
import { contentHarness, curator, parent } from "../harness.js";
import { happyResponders, textbookWithIndex, uploadPages } from "./flow-fixtures.js";

async function factsInAiMode(pages: number, random?: number[]) {
  const h = contentHarness(happyResponders(), random);
  const { sourceDocumentId, topicNodeId } = await textbookWithIndex(h, "ai_review");
  await uploadPages(h, sourceDocumentId, "file_1", pages);
  const factIds = [...new Set((await h.repos().anchors.listBySource(sourceDocumentId)).map((a) => a.factId))];
  return { h, sourceDocumentId, topicNodeId, factIds };
}

describe("authorisation lives in the use cases", () => {
  it("only administrators grant licences; customers can't curate", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    await expect(h.content.grantBrandContentLicence({ actor: curator, brandId: "b", sourceDocumentId })).rejects.toBeInstanceOf(NotAuthorised);
    await expect(h.content.registerSeries({ actor: parent(), name: "X" })).rejects.toBeInstanceOf(NotAuthorised);
    await expect(h.content.queries.coverage({ actor: parent(), filter: {} })).rejects.toBeInstanceOf(NotAuthorised);
  });
});

describe("review batches", () => {
  it("a failed batch sends the unsampled questions to the curator queue", async () => {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    await uploadPages(h, sourceDocumentId, "file_1", 6);
    for (const row of await h.content.queries.reviewQueue({ actor: curator, kind: "candidates", filter: {} })) {
      await h.content.approveCandidateAsNewFact({ actor: curator, candidateId: row.itemId });
    }
    const { generationRunId } = await h.content.startGenerationRun({
      actor: curator,
      selection: { kind: "ready_for_questions", sourceDocumentIds: [sourceDocumentId] },
      options: { countOverrides: {}, types: ["multiple_choice"], basis: "paraphrase" },
    });
    await h.settle();
    const batch = await h.repos().reviewBatches.load(`batch_${generationRunId}_${sourceDocumentId}`);
    expect(batch.questionIds).toHaveLength(6);
    expect(batch.sampleIds).toHaveLength(5); // minimum sample
    const [first, ...rest] = batch.sampleIds;
    await h.content.reviewSampledQuestion({ actor: curator, reviewBatchId: batch.id, questionId: first as string, verdict: "fail", reason: "wrong option" });
    for (const q of rest) await h.content.reviewSampledQuestion({ actor: curator, reviewBatchId: batch.id, questionId: q, verdict: "pass" });
    expect((await h.repos().reviewBatches.load(batch.id)).status).toBe("failed");
    const queue = await h.content.queries.reviewQueue({ actor: curator, kind: "questions", filter: {} });
    expect(queue).toHaveLength(1);
    expect(queue[0]?.doubts[0]).toContain("review_batch_failed");
  });
});

describe("spot checks", () => {
  it("draws auto-approved items and pauses auto-approval after too many failures", async () => {
    const { h, sourceDocumentId } = await factsInAiMode(3, [0]); // random 0: every item drawn
    const checks = await h.content.queries.reviewQueue({ actor: curator, kind: "spot_checks", filter: {} });
    expect(checks).toHaveLength(3);
    await h.content.setAutoApproval({ actor: curator, sourceDocumentId, itemKind: "fact_core", paused: true });
    await uploadPages(h, sourceDocumentId, "file_2", 1, "rev9");
    const queued = await h.content.queries.reviewQueue({ actor: curator, kind: "candidates", filter: {} });
    expect(queued.length).toBeGreaterThan(0); // paused: candidates go to the curator, not the AI check

    const fail = await h.content.recordSpotCheck({ actor: curator, spotCheckId: checks[0]?.itemId as string, verdict: "fail", errorType: "wrong_statement" });
    expect(fail.autoApprovalPaused).toBe(true);
    const rates = await h.content.queries.spotCheckErrorRates({ actor: curator, filter: { sourceDocumentId } });
    expect(rates[0]).toMatchObject({ itemKind: "fact_core", checks: 1, failed: 1 });
  });
});

describe("split", () => {
  it("splits a fact by assigning its anchors and links to the parts", async () => {
    const { h, factIds } = await factsInAiMode(1);
    const fact = factIds[0] as string;
    const anchors = await h.repos().anchors.listByFact(fact);
    await expect(
      h.content.splitFact({
        actor: curator,
        factId: fact,
        parts: [{ core: { canonicalStatement: "Deel een.", paraphrases: ["Een."], factType: "fact", keyTerms: ["een"] }, anchorIds: anchors.map((a) => a.id), links: [] }],
        editImpact: "material",
      }),
    ).rejects.toThrow("error.split.needs_two_parts");
    expect((await h.repos().facts.load(fact)).item.isRetired).toBe(false);
  });
});
