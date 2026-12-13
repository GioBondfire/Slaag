import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { contentCatalogue } from "../../public/content-catalogue.js";
import { curator, parent } from "../harness.js";
import { postgresContentHarness, resetDatabase } from "../postgres-harness.js";
import { happyResponders, textbookWithIndex, uploadPages } from "./flow-fixtures.js";

const url = process.env.DATABASE_URL;

/**
 * Paths that must not race (ARCHITECTURE.md rows 19–23, R17) and the vertical slice
 * (CONTENT-MODULE-STRUCTURE.md › First build step), on real PostgreSQL with concurrent calls.
 */
describe.skipIf(!url)("no-race paths on PostgreSQL", () => {
  const h = url ? postgresContentHarness(url, happyResponders()) : undefined;
  beforeEach(async () => resetDatabase(h!.db));
  afterAll(async () => h?.pool.end());

  async function oneCandidate() {
    const { sourceDocumentId, topicNodeId } = await textbookWithIndex(h!);
    await uploadPages(h!, sourceDocumentId, "file_1", 1);
    const [row] = await h!.content.queries.reviewQueue({ actor: curator, kind: "candidates", filter: { sourceDocumentId } });
    return { sourceDocumentId, topicNodeId, candidateId: row!.itemId };
  }

  it("vertical slice: a double-clicked approval is applied once and Prep finds the fact only with a licence (row 20)", async () => {
    const { sourceDocumentId, topicNodeId, candidateId } = await oneCandidate();
    const results = await Promise.allSettled([
      h!.content.approveCandidateAsNewFact({ actor: curator, candidateId }),
      h!.content.approveCandidateAsNewFact({ actor: curator, candidateId }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const anchors = await h!.repos().anchors.listBySource(sourceDocumentId);
    expect(new Set(anchors.map((a) => a.factId)).size).toBe(1);

    // The catalogue changed in the approval's own transaction (R4): no event handler has run.
    const catalogue = contentCatalogue(h!.content);
    const scope = { sourceDocumentId, kind: "index_nodes" as const, nodeIds: [topicNodeId] };
    expect((await catalogue.resolveScope("brand_1", scope)).facts).toHaveLength(1);
    expect(await catalogue.resolveScope("brand_without_licence", scope)).toMatchObject({ status: "unavailable", reason: "not_licensed" });
  });

  it("two curators editing one fact core at once: one wins, one open draft (row 19)", async () => {
    const { candidateId } = await oneCandidate();
    const { factId } = await h!.content.approveCandidateAsNewFact({ actor: curator, candidateId });
    const edit = (statement: string) =>
      h!.content.editFactCore({ actor: curator, factId, core: { canonicalStatement: statement, paraphrases: ["x"], factType: "fact", keyTerms: ["x"] } });
    const results = await Promise.allSettled([edit("Eerste wysiging."), edit("Tweede wysiging.")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { key: "error.concurrency_conflict" } });
    const fact = await h!.repos().facts.load(factId);
    expect(fact.item.versions.filter((v) => v.state === "draft" || v.state === "in_review")).toHaveLength(1);
  });
});
