import type { ActorRef } from "../../shared/kernel/actor.js";
import type { FactCore } from "../domain/facts/fact-core.js";
import type { AnchorContent } from "../domain/facts/source-anchor.js";
import type { QuestionContent } from "../domain/questions/question.js";
import { RUBRIC_FORMAT_VERSION } from "../public/catalogue-contract/rubric-v1.js";

export const T0 = new Date("2027-01-10T08:00:00Z");
export const curatorRef: ActorRef = { kind: "staff", userId: "u_curator" };
export const systemRef: ActorRef = { kind: "system", process: "test" };

export function core(statement = "Fotosintese is hoe plante hul eie kos maak.", over: Partial<FactCore> = {}): FactCore {
  return { canonicalStatement: statement, paraphrases: [`Parafrase: ${statement}`], factType: "definition", keyTerms: ["fotosintese"], ...over };
}

export function anchorContent(over: Partial<AnchorContent> = {}): AnchorContent {
  return {
    sourceDocumentId: "src_1",
    pageVersionIds: ["pv_1"],
    pageNumbers: [12],
    editionLabel: null,
    section: null,
    region: { pageVersionId: "pv_1", x: 0.1, y: 0.2, width: 0.5, height: 0.1 },
    verbatim: "Fotosintese is die proses waardeur plante hul eie kos maak.",
    indexNodeId: null,
    standardRefs: [],
    standardOverride: false,
    positionType: "margin_keyword_box",
    importance: { tier: "core", weight: 90, signal: "margin_keyword" },
    ...over,
  };
}

export function writtenQuestion(factIds: string[], anchorIds: string[], over: Partial<QuestionContent> = {}): QuestionContent {
  return {
    type: "define_term",
    difficulty: "medium",
    factIds,
    anchorIds,
    basis: "paraphrase",
    body: { prompt: "Wat is fotosintese?" },
    modelAnswer: { text: "Plante maak hul eie kos met sonlig, water en koolstofdioksied.", citedFactIds: [factIds[0] ?? "f"] },
    rubric: {
      formatVersion: RUBRIC_FORMAT_VERSION,
      questionType: "define_term",
      rule: {
        kind: "written",
        written: {
          keyPoints: [
            { id: "K1", statement: "plants make their own food", weight: 2, required: true, acceptedPhrasings: [], factIds: [factIds[0] ?? "f"] },
            { id: "K2", statement: "energy from sunlight", weight: 1, required: false, acceptedPhrasings: [], factIds: [] },
            { id: "K3", statement: "from water and carbon dioxide", weight: 1, required: false, acceptedPhrasings: [], factIds: [] },
          ],
          correctThreshold: 4,
          partialThreshold: 2,
          misconceptions: [],
          neverCorrect: [],
          tolerance: { spellingSlips: true },
        },
      },
    },
    exhibitId: null,
    ...over,
  };
}

export function multipleChoiceQuestion(factIds: string[], anchorIds: string[]): QuestionContent {
  return {
    type: "multiple_choice",
    difficulty: "easy",
    factIds,
    anchorIds,
    basis: "paraphrase",
    body: {
      prompt: "Wat maak plante tydens fotosintese?",
      options: [
        { id: "a", text: "Kos" },
        { id: "b", text: "Klippe" },
      ],
    },
    modelAnswer: { text: "Plante maak kos.", citedFactIds: [factIds[0] ?? "f"] },
    rubric: { formatVersion: RUBRIC_FORMAT_VERSION, questionType: "multiple_choice", rule: { kind: "choice", correctOptionIds: ["a"] } },
    exhibitId: null,
  };
}
