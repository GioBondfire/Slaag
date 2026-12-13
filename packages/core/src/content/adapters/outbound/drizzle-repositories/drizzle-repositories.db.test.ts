import { contentSchema } from "@slaag/db";
import { drizzle, sql } from "@slaag/db/orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleUnitOfWork } from "../../../../shared/adapters/drizzle/drizzle-unit-of-work.js";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import { ConcurrencyConflict } from "../../../../shared/kernel/errors.js";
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
import { admin, contentHarness, curator, parent } from "../../../test-support/harness.js";
import { happyResponders, textbookWithIndex, uploadPages } from "../../../test-support/flows/flow-fixtures.js";
import { contentRepositories } from "./index.js";

/**
 * Round-trip contract for the Drizzle repositories: every aggregate the end-to-end flow produces
 * (in memory) is saved to PostgreSQL and loaded back unchanged. Needs DATABASE_URL (migrated).
 */
// biome-ignore lint: restore signatures differ per aggregate
type Restore = (s: any, r: number) => { id: string; storedRevision: number; snapshot(): unknown; markSaved(r: number): void };
/** In-memory table → repository key, in foreign-key order. */
const ORDER: [string, keyof ContentRepositories, Restore][] = [
  ["series", "series", Series.restore],
  ["standards", "standards", Standard.restore],
  ["source_documents", "sourceDocuments", SourceDocument.restore],
  ["standard_nodes", "standardNodes", StandardNode.restore],
  ["standard_node_candidates", "standardNodeCandidates", StandardNodeCandidate.restore],
  ["brand_content_licences", "brandLicences", BrandContentLicence.restore],
  ["index_trees", "indexTrees", IndexTree.restore],
  ["uploads", "uploads", Upload.restore],
  ["pages", "pages", Page.restore],
  ["page_versions", "pageVersions", PageVersion.restore],
  ["source_pipelines", "sourcePipelines", SourcePipeline.restore],
  ["fact_candidates", "factCandidates", FactCandidate.restore],
  ["ai_tasks", "aiTasks", AiTask.restore],
  ["ai_routing_table", "aiRoutingTable", AiRoutingTable.restore],
  ["facts", "facts", Fact.restore],
  ["anchors", "anchors", SourceAnchor.restore],
  ["link_sets", "linkSets", FactLinkSet.restore],
  ["exhibits", "exhibits", Exhibit.restore],
  ["questions", "questions", Question.restore],
  ["generation_runs", "generationRuns", GenerationRun.restore],
  ["review_batches", "reviewBatches", ReviewBatch.restore],
  ["reviewer_modes", "reviewerModes", ReviewerMode.restore],
  ["spot_checks", "spotChecks", SpotCheck.restore],
  ["spot_check_tallies", "spotCheckTallies", SpotCheckTally.restore],
  ["problem_reports", "problemReports", ProblemReport.restore],
];

/** A review batch's sample is a set: its rows keep file order, not draw order. */
const normalise = (s: unknown) => {
  const o = s as { sampleIds?: string[] };
  return o.sampleIds ? { ...o, sampleIds: [...o.sampleIds].sort() } : s;
};

const url = process.env.DATABASE_URL;
const pool = url ? new Pool({ connectionString: url }) : undefined;
const db = pool ? (drizzle(pool) as unknown as Db) : undefined;

describe.skipIf(!url)("Drizzle Content repositories (PostgreSQL)", () => {
  beforeAll(async () => {
    const tables = Object.values(contentSchema)
      .filter((t) => typeof t === "object" && t !== null && Symbol.for("drizzle:Name") in t)
      .map((t) => `content."${(t as unknown as Record<symbol, string>)[Symbol.for("drizzle:Name")]}"`);
    await db!.execute(sql.raw(`truncate ${tables.join(", ")} cascade`));
  });
  afterAll(async () => pool?.end());

  it("round-trips every aggregate the end-to-end flow produces", async () => {
    // Produce a realistic set of aggregates in memory.
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    await uploadPages(h, sourceDocumentId, "file_1", 2);
    for (const c of await h.content.queries.reviewQueue({ actor: curator, kind: "candidates", filter: { sourceDocumentId } })) {
      await h.content.approveCandidateAsNewFact({ actor: curator, candidateId: c.itemId });
    }
    await h.settle();
    const { generationRunId } = await h.content.startGenerationRun({
      actor: curator,
      selection: { kind: "ready_for_questions", sourceDocumentIds: [sourceDocumentId] },
      options: { countOverrides: {}, types: ["multiple_choice", "define_term"], basis: "paraphrase" },
    });
    await h.settle();
    const batch = await h.repos().reviewBatches.load(`batch_${generationRunId}_${sourceDocumentId}`);
    for (const q of batch.sampleIds) await h.content.reviewSampledQuestion({ actor: curator, reviewBatchId: batch.id, questionId: q, verdict: "pass" });
    await h.settle();
    await h.content.grantBrandContentLicence({ actor: admin, brandId: "brand_1", sourceDocumentId });
    const q = batch.questionIds[0] as string;
    await h.content
      .reportProblem({ actor: parent(), reporter: { brand: "brand_1", accountId: "acc_1", childId: null }, servedIn: "ses_1", questionId: q, version: 1, clientReportId: "cr_1", reason: "Die antwoord is verkeerd." })
      .catch(() => undefined);

    const uow = new DrizzleUnitOfWork(db!, contentRepositories, "content");
    let count = 0;
    for (const [name, key, restore] of ORDER) {
      const rows = [...h.tables.table<{ id: string }>(name).values()];
      for (const row of rows) {
        const state = structuredClone(row.state);
        await uow.run(async ({ repos }) => {
          const repo = repos[key] as unknown as Repository<ReturnType<Restore>>;
          await repo.save(restore(state, 0));
          const loaded = await repo.load(state.id);
          expect(normalise(loaded.snapshot()), `${name} ${state.id}`).toEqual(normalise(state));
          expect(loaded.storedRevision).toBe(1);
          // A second save is an update at the next revision.
          await repo.save(loaded);
          expect((await repo.load(state.id)).storedRevision).toBe(2);
          // A stale copy conflicts.
          await expect(repo.save(restore(state, 1))).rejects.toBeInstanceOf(ConcurrencyConflict);
        });
        count++;
      }
    }
    expect(count).toBeGreaterThan(20);
  });

  it("round-trips aggregates the flow does not produce (links, exhibits, standard nodes, routes, spot checks)", async () => {
    const uow = new DrizzleUnitOfWork(db!, contentRepositories, "content");
    const at = new Date("2027-01-10T08:00:00Z");
    const by = { kind: "staff", userId: "u_curator" } as const;
    const roundTrip = async <A extends ReturnType<Restore>>(key: keyof ContentRepositories, a: A, restore: Restore) =>
      uow.run(async ({ repos }) => {
        const repo = repos[key] as unknown as Repository<A>;
        const state = structuredClone(a.snapshot());
        await repo.save(a);
        expect((await repo.load(a.id)).snapshot()).toEqual(state);
        return restore;
      });

    const [f1, f2] = await db!.select({ id: contentSchema.facts.id }).from(contentSchema.facts).limit(2);
    const [pv] = await db!.select().from(contentSchema.pageVersions).limit(1);
    expect(f1 && f2 && pv).toBeTruthy();

    await roundTrip("standards", Standard.register("std_1", { name: "CAPS", levelNames: ["vak", "graad"], mappingDepth: 2, openness: "open" }), Standard.restore);
    const node = StandardNode.create("std_1_n1", { standardId: "std_1", level: 1, parentId: null, order: 0 }, "af", { title: "Lewe", description: "Lewe en lewende dinge", contentItems: ["selle"] });
    node.setText("en", { title: "Life", description: "Life and living", contentItems: [] });
    node.setMetadata({ teachingTimeHours: 4 });
    await roundTrip("standardNodes", node, StandardNode.restore);

    // Every approved fact already has a link set: add a derived version with a link.
    await uow.run(async ({ repos }) => {
      const set = await repos.linkSets.load(f1!.id);
      set.repointDerived([{ type: "part_of", targetFactId: f2!.id, position: 1 }], by, at);
      const state = structuredClone(set.snapshot());
      await repos.linkSets.save(set);
      expect((await repos.linkSets.load(f1!.id)).snapshot()).toEqual(state);
    });
    const pointing = await uow.run(({ repos }) => repos.linkSets.listPointingAt([f2!.id]));
    expect(pointing.map((l) => l.id)).toEqual([f1!.id]);

    const exhibit = Exhibit.record("ex_1", {
      sourceDocumentId: pv!.sourceDocumentId,
      pageVersionId: pv!.id,
      region: { pageVersionId: pv!.id, x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
      type: "diagram",
      caption: "Die blaar",
      mediaRef: "media/ex_1.png",
      linkedFactIds: [f1!.id],
    });
    await roundTrip("exhibits", exhibit, Exhibit.restore);
    expect((await uow.run(({ repos }) => repos.exhibits.listByFact(f1!.id))).map((e) => e.id)).toEqual(["ex_1"]);

    const table = AiRoutingTable.restore({ id: "default", routes: {}, shadows: {} }, 0);
    table.setRoute("page_reading", { provider: "anthropic", model: "m", promptVersion: "v1" }, by, at);
    table.setShadow("page_reading", { route: { provider: "anthropic", model: "m2", promptVersion: "v2" }, sampleRate: 0.1 }, by, at);
    await roundTrip("aiRoutingTable", table, AiRoutingTable.restore);

    const check = SpotCheck.draw("sc_1", { itemKind: "question", itemId: "q_1", version: 1, sourceDocumentId: pv!.sourceDocumentId, drawnAt: at });
    check.recordResult("fail", by, at, "wrong_answer");
    await roundTrip("spotChecks", check, SpotCheck.restore);
    const tally = SpotCheckTally.start(pv!.sourceDocumentId, "question");
    tally.record("fail", at);
    tally.pauseByHand(at);
    await roundTrip("spotCheckTallies", tally, SpotCheckTally.restore);
  });
});
