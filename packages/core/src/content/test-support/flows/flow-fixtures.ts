import type { FakeResponders } from "../../adapters/outbound/fakes/fake-content-ai.js";
import { admin, type ContentHarness, curator } from "../harness.js";

/** Page n's single fact, written so every page yields a distinct candidate. */
export const statementOf = (page: number) => `Feit nommer ${page} oor fotosintese.`;

/** AI responders for the whole ingestion and generation path (curator-quality answers). */
export function happyResponders(): FakeResponders {
  return {
    index_proposal: () => ({
      nodes: [
        { key: "t1", parentKey: null, level: "term", title: "Kwartaal 1", pageFrom: 1, pageTo: 20, standardRefs: [] },
        { key: "t1a", parentKey: "t1", level: "topic", title: "Fotosintese", pageFrom: 1, pageTo: 10, standardRefs: [] },
        { key: "t1b", parentKey: "t1", level: "topic", title: "Respirasie", pageFrom: 11, pageTo: 20, standardRefs: [] },
      ],
    }),
    page_reading: (input) => ({
      printedPageNumber: input.fileIndex + 1,
      blocks: [
        { kind: "heading", text: "Fotosintese", region: { x: 0, y: 0.05, width: 1, height: 0.05 } },
        { kind: "margin_keyword_box", text: statementOf(input.fileIndex + 1), region: { x: 0.8, y: 0.3, width: 0.2, height: 0.1 } },
      ],
      quality: { legibility: 0.95, issues: [] },
      exhibits: [],
    }),
    candidate_extraction: (input) => ({
      candidates: [
        {
          key: "c1",
          statement: statementOf(input.page.pageNumber ?? 0),
          paraphrases: [`Parafrase van ${input.page.pageNumber}`],
          factType: "definition",
          keyTerms: [`term${input.page.pageNumber}`],
          verbatim: statementOf(input.page.pageNumber ?? 0),
          positionType: "margin_keyword_box",
          signal: "margin_keyword",
          importance: { tier: "core", weight: 90 },
          region: { x: 0.8, y: 0.3, width: 0.2, height: 0.1 },
          continuesOnNextPage: null,
          links: [],
        },
      ],
    }),
    match_judgement: (input) => ({
      judgements: input.candidates.map((c) => {
        const same = c.shortlist.find((e) => e.statement === c.statement);
        return {
          candidateId: c.candidateId,
          verdict: same ? ("same" as const) : ("new" as const),
          factId: same?.factId ?? null,
          anchorId: same?.anchorId ?? null,
          coreChange: null,
          reasoning: same ? "same statement" : "nothing similar",
        };
      }),
    }),
    question_generation: (input) => ({
      questions: input.facts.flatMap((f) => [
        {
          type: "multiple_choice" as const,
          difficulty: "easy" as const,
          factIds: [f.factId],
          body: { prompt: `Kies die regte stelling oor ${f.keyTerms[0]}`, options: [{ id: "a", text: f.statement }, { id: "b", text: "Iets anders" }] },
          answerKey: { kind: "choice" as const, correctOptionIds: ["a"] },
          writtenRubric: null,
          modelAnswer: { text: f.statement, citedFactIds: [f.factId] },
        },
        {
          type: "define_term" as const,
          difficulty: "medium" as const,
          factIds: [f.factId],
          body: { prompt: `Definieer ${f.keyTerms[0]}` },
          answerKey: null,
          writtenRubric: {
            keyPoints: [{ id: "K1", statement: f.statement, weight: 2, required: true, acceptedPhrasings: [], factIds: [f.factId] }],
            correctThreshold: 2,
            partialThreshold: 1,
            misconceptions: [],
            neverCorrect: [],
            tolerance: { spellingSlips: true },
          },
          modelAnswer: { text: f.statement, citedFactIds: [f.factId] },
        },
      ]),
    }),
    model_answer_check: (input) => ({ results: input.items.map((i) => ({ key: i.key, onlyFromFacts: true, reason: null })) }),
    duplicate_question_check: () => ({ duplicates: [] }),
    ai_review: () => ({ verdict: "confident", reasons: [] }),
  };
}

/** Registers a closed textbook licensed to brand_1, with a confirmed index tree. */
export async function textbookWithIndex(h: ContentHarness, mode: "curator_review" | "ai_review" = "curator_review") {
  const { seriesId } = await h.content.registerSeries({ actor: curator, name: "Platinum" });
  const { sourceDocumentId } = await h.content.registerSourceDocument({
    actor: curator,
    title: "Platinum Natuurwetenskappe Graad 7",
    seriesId,
    grade: 7,
    subject: "natural_sciences",
    language: "af",
    openness: "closed",
  });
  await h.content.grantBrandContentLicence({ actor: admin, brandId: "brand_1", sourceDocumentId });
  await h.content.setReviewerMode({ actor: curator, scope: { kind: "source_document", sourceDocumentId }, mode });
  await h.content.uploadTableOfContents({ actor: curator, sourceDocumentId, sourceFileId: "toc", revision: "r1" });
  await h.settle();
  await h.content.confirmIndexTree({
    actor: curator,
    sourceDocumentId,
    nodes: [
      { key: "t1", parentKey: null, level: "term", title: "Kwartaal 1", pageFrom: 1, pageTo: 20 },
      { key: "t1a", parentKey: "t1", level: "topic", title: "Fotosintese", pageFrom: 1, pageTo: 10 },
      { key: "t1b", parentKey: "t1", level: "topic", title: "Respirasie", pageFrom: 11, pageTo: 20 },
    ],
  });
  await h.settle();
  const tree = await h.repos().indexTrees.load(sourceDocumentId);
  const topic = tree.snapshot().nodes.find((n) => n.title === "Fotosintese")?.id as string;
  return { seriesId, sourceDocumentId, topicNodeId: topic };
}

/** Uploads a file of `pages` pages and runs the pipeline to Gate 1. */
export async function uploadPages(h: ContentHarness, sourceDocumentId: string, fileId: string, pages: number, revision = "rev1") {
  h.sources.add(fileId, pages, revision);
  const res = await h.content.registerUpload({ actor: curator, sourceDocumentId, sourceFileId: fileId, pageRanges: [{ from: 1, to: pages }] });
  await h.settle();
  return res;
}
