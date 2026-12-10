/**
 * Question types, defined once (ARCHITECTURE.md › Change impact: a new question type touches
 * generation, Marking and client rendering, and is defined here only).
 *
 * Mechanical types are marked entirely by code; judgement types have written answers judged
 * per key point. Gate 2 under curator review: mechanical → sampled ReviewBatch, judgement → full review.
 */
export const QUESTION_TYPES = {
  multiple_choice: { marking: "mechanical" },
  true_false: { marking: "mechanical" },
  fill_in_blank: { marking: "mechanical" },
  matching: { marking: "mechanical" },
  ordering: { marking: "mechanical" },
  true_false_with_correction: { marking: "judgement" },
  define_term: { marking: "judgement" },
  missing_step: { marking: "judgement" },
  why: { marking: "judgement" },
  paragraph: { marking: "judgement" },
  /** Deferred (Debt Ledger D3): defined so the contract is stable; never generated in v1. */
  label_diagram: { marking: "judgement" },
} as const;

export type QuestionType = keyof typeof QUESTION_TYPES;
export const QUESTION_TYPE_NAMES = Object.keys(QUESTION_TYPES) as QuestionType[];

export const isMechanical = (t: QuestionType): boolean => QUESTION_TYPES[t].marking === "mechanical";

/** Types the generator may produce in v1. */
export const GENERATABLE_TYPES = QUESTION_TYPE_NAMES.filter((t) => t !== "label_diagram");

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
