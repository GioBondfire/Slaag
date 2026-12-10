import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contentCatalogue } from "../../public/content-catalogue.js";
import { curator, parent } from "../harness.js";
import { postgresContentHarness, resetDatabase } from "../postgres-harness.js";
import { happyResponders, statementOf, textbookWithIndex, uploadPages } from "./flow-fixtures.js";

const url = process.env.DATABASE_URL;

/** The main flow on PostgreSQL: repositories, read models, outbox relay and projection together. */
describe.skipIf(!url)("upload → live catalogue on PostgreSQL", () => {
  const h = url ? postgresContentHarness(url, happyResponders()) : undefined;
  beforeAll(async () => resetDatabase(h!.db));
  afterAll(async () => h?.pool.end());

  it("takes a textbook from upload to questions Prep can use", async () => {
    const { sourceDocumentId, topicNodeId } = await textbookWithIndex(h!);
    await uploadPages(h!, sourceDocumentId, "file_1", 2);
    const status = await h!.content.queries.pipelineStatus({ actor: curator, filter: { sourceDocumentId } });
    expect(status[0]?.countsByState).toEqual({ in_review: 2 });

    const queue = await h!.content.queries.reviewQueue({ actor: curator, kind: "candidates", filter: { sourceDocumentId } });
    expect(queue.map((r) => r.summary).sort()).toEqual([statementOf(1), statementOf(2)]);
    for (const row of queue) await h!.content.approveCandidateAsNewFact({ actor: curator, candidateId: row.itemId });
    await h!.settle();

    const { generationRunId } = await h!.content.startGenerationRun({
      actor: curator,
      selection: { kind: "ready_for_questions", sourceDocumentIds: [sourceDocumentId] },
      options: { countOverrides: {}, types: ["multiple_choice", "define_term"], basis: "paraphrase" },
    });
    await h!.settle();
    expect((await h!.repos().generationRuns.load(generationRunId)).perSource[sourceDocumentId]?.created).toBe(4);

    const sampled = await h!.content.queries.reviewQueue({ actor: curator, kind: "sampled_questions", filter: { sourceDocumentId } });
    expect(sampled).toHaveLength(2);
    for (const q of sampled) await h!.content.reviewSampledQuestion({ actor: curator, reviewBatchId: q.summary, questionId: q.itemId, verdict: "pass" });
    const written = await h!.content.queries.reviewQueue({ actor: curator, kind: "questions", filter: {} });
    expect(written).toHaveLength(2);
    for (const row of written) {
      await h!.content.reviewItemVersion({ actor: curator, itemKind: "question", itemId: row.itemId, version: row.version ?? 1, decision: { verdict: "approve" } });
    }
    await h!.settle();

    const catalogue = contentCatalogue(h!.content);
    const { status: scopeStatus, facts } = await catalogue.resolveScope("brand_1", { sourceDocumentId, kind: "index_nodes", nodeIds: [topicNodeId] });
    expect(scopeStatus).toBe("covered");
    expect(facts).toHaveLength(2);
    const pages = (await catalogue.resolveScope("brand_1", { sourceDocumentId, kind: "page_ranges", ranges: [{ from: 2, to: 2 }] })).facts;
    expect(pages).toHaveLength(1);
    const bundle = await catalogue.sessionBundle("brand_1", sourceDocumentId, facts.map((f) => f.factId), {});
    expect(bundle).toHaveLength(4);
    expect((await catalogue.resolveScope("other_brand", { sourceDocumentId, kind: "index_nodes", nodeIds: [topicNodeId] })).status).toBe("unavailable");

    const history = await h!.content.queries.itemHistory({ actor: curator, itemKind: "question", itemId: bundle[0]!.questionId });
    expect(history?.versions[0]?.state).toBe("approved");
    void parent;
  });
});
