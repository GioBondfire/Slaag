import { z } from "zod";
import { QUESTION_TYPE_NAMES } from "./question-types.js";

/**
 * Rubric format version 1 (ARCHITECTURE.md › Content: rubric format). Part of the catalogue's
 * published contract; Prep's Marking is its only interpreter. For written types the evaluator
 * judges each key point and code decides the Verdict.
 */
export const RUBRIC_FORMAT_VERSION = 1 as const;

export const KeyPointV1 = z.object({
  id: z.string().min(1),
  statement: z.string().min(1),
  weight: z.number().positive(),
  required: z.boolean(),
  acceptedPhrasings: z.array(z.string()),
  factIds: z.array(z.string()),
});
export type KeyPointV1 = z.infer<typeof KeyPointV1>;

export const WrittenRubricV1 = z
  .object({
    keyPoints: z.array(KeyPointV1).min(1),
    /** Correct when all required points are met AND total weight ≥ correctThreshold. */
    correctThreshold: z.number().positive(),
    /** Partial when total weight ≥ partialThreshold. */
    partialThreshold: z.number().positive(),
    /** Any match forces Incorrect. */
    misconceptions: z.array(z.object({ id: z.string().min(1), statement: z.string().min(1) })),
    /** Answers that must never pass. */
    neverCorrect: z.array(z.string()),
    /** Spelling slips allowed; key terms must be recognisable (AC-E12). */
    tolerance: z.object({ spellingSlips: z.boolean() }),
  })
  .refine((r) => r.partialThreshold <= r.correctThreshold, { message: "partialThreshold must not exceed correctThreshold" })
  .refine((r) => r.correctThreshold <= r.keyPoints.reduce((s, k) => s + k.weight, 0), {
    message: "correctThreshold must be reachable",
  })
  .refine((r) => new Set(r.keyPoints.map((k) => k.id)).size === r.keyPoints.length, { message: "key point ids must be unique" });
export type WrittenRubricV1 = z.infer<typeof WrittenRubricV1>;

export const MarkingRuleV1 = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("choice"), correctOptionIds: z.array(z.string()).min(1) }),
  z.object({ kind: z.literal("true_false"), correctValue: z.boolean(), correction: WrittenRubricV1.optional() }),
  z.object({
    kind: z.literal("blank"),
    blanks: z
      .array(z.object({ acceptedAnswers: z.array(z.string().min(1)).min(1), spelling: z.enum(["exact", "tolerant"]) }))
      .min(1),
  }),
  z.object({
    kind: z.literal("matching"),
    pairs: z.array(z.object({ leftId: z.string(), rightId: z.string() })).min(2),
    partialWhen: z.object({ minCorrectPairs: z.number().int().positive() }),
  }),
  z.object({
    kind: z.literal("ordering"),
    sequence: z.array(z.string()).min(2),
    partialWhen: z.object({ minRunInOrder: z.number().int().positive() }),
  }),
  z.object({ kind: z.literal("written"), written: WrittenRubricV1 }),
]);
export type MarkingRuleV1 = z.infer<typeof MarkingRuleV1>;

export const RubricV1 = z.object({
  formatVersion: z.literal(RUBRIC_FORMAT_VERSION),
  questionType: z.enum(QUESTION_TYPE_NAMES as [string, ...string[]]),
  rule: MarkingRuleV1,
});
export type RubricV1 = z.infer<typeof RubricV1>;

/** Which marking-rule kind each question type uses. */
export const RULE_KIND_BY_TYPE = {
  multiple_choice: "choice",
  true_false: "true_false",
  true_false_with_correction: "true_false",
  fill_in_blank: "blank",
  matching: "matching",
  ordering: "ordering",
  define_term: "written",
  missing_step: "written",
  why: "written",
  paragraph: "written",
  label_diagram: "written",
} as const satisfies Record<string, MarkingRuleV1["kind"]>;
