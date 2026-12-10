import { invariant } from "../../../shared/kernel/errors.js";
import type { QuestionBody } from "../../public/catalogue-contract/live-question.js";
import { isMechanical, type QuestionType } from "../../public/catalogue-contract/question-types.js";
import { RUBRIC_FORMAT_VERSION, type RubricV1, type WrittenRubricV1 } from "../../public/catalogue-contract/rubric-v1.js";

/** The answer key the generator returns with a mechanical question; the rubric is derived from it by code. */
export type AnswerKey =
  | { kind: "choice"; correctOptionIds: string[] }
  | { kind: "true_false"; correctValue: boolean }
  | { kind: "blank"; blanks: { acceptedAnswers: string[]; spelling?: "exact" | "tolerant" }[] }
  | { kind: "matching"; pairs: { leftId: string; rightId: string }[] }
  | { kind: "ordering"; sequence: string[] };

/**
 * Derives rubrics for mechanical types from the question (correct option, sequence, blank,
 * ordering partial credit). Mechanical rubrics are never written by the AI.
 *
 * Partial-credit defaults (an assumption, see CONTENT-IMPLEMENTATION.md): ordering is partial when
 * the longest run in correct order covers at least half the items; matching when at least half
 * the pairs are correct. Blanks default to tolerant spelling (AC-E12).
 */
export const MechanicalRubric = {
  derive(type: QuestionType, body: QuestionBody, key: AnswerKey, correction?: WrittenRubricV1): RubricV1 {
    invariant(isMechanical(type) || type === "true_false_with_correction", "error.rubric.not_mechanical", { type });
    const rubric = (rule: RubricV1["rule"]): RubricV1 => ({ formatVersion: RUBRIC_FORMAT_VERSION, questionType: type, rule });
    switch (key.kind) {
      case "choice": {
        invariant(type === "multiple_choice", "error.rubric.key_mismatch", { type, key: key.kind });
        const ids = new Set((body.options ?? []).map((o) => o.id));
        invariant(ids.size >= 2, "error.rubric.choice_needs_options");
        invariant(key.correctOptionIds.length >= 1 && key.correctOptionIds.every((id) => ids.has(id)), "error.rubric.choice_unknown_option");
        return rubric({ kind: "choice", correctOptionIds: key.correctOptionIds });
      }
      case "true_false": {
        invariant(type === "true_false" || type === "true_false_with_correction", "error.rubric.key_mismatch", { type, key: key.kind });
        invariant(type === "true_false" || correction !== undefined || key.correctValue, "error.rubric.correction_required");
        return rubric({ kind: "true_false", correctValue: key.correctValue, ...(correction ? { correction } : {}) });
      }
      case "blank": {
        invariant(type === "fill_in_blank", "error.rubric.key_mismatch", { type, key: key.kind });
        invariant(key.blanks.length >= 1, "error.rubric.blank_needs_answers");
        return rubric({
          kind: "blank",
          blanks: key.blanks.map((b) => ({ acceptedAnswers: b.acceptedAnswers, spelling: b.spelling ?? "tolerant" })),
        });
      }
      case "matching": {
        invariant(type === "matching", "error.rubric.key_mismatch", { type, key: key.kind });
        const left = new Set((body.matchLeft ?? []).map((o) => o.id));
        const right = new Set((body.matchRight ?? []).map((o) => o.id));
        invariant(
          key.pairs.length >= 2 && key.pairs.every((p) => left.has(p.leftId) && right.has(p.rightId)),
          "error.rubric.matching_unknown_item",
        );
        return rubric({ kind: "matching", pairs: key.pairs, partialWhen: { minCorrectPairs: Math.ceil(key.pairs.length / 2) } });
      }
      case "ordering": {
        invariant(type === "ordering", "error.rubric.key_mismatch", { type, key: key.kind });
        const items = new Set((body.orderItems ?? []).map((o) => o.id));
        invariant(
          key.sequence.length >= 2 && key.sequence.length === items.size && key.sequence.every((id) => items.has(id)),
          "error.rubric.ordering_items",
        );
        return rubric({ kind: "ordering", sequence: key.sequence, partialWhen: { minRunInOrder: Math.ceil(key.sequence.length / 2) } });
      }
    }
  },
};
