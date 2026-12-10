import { z } from "zod";
import { LINK_TYPES } from "../../../../domain/facts/fact-link-set.js";
import { IMPORTANCE_TIERS } from "../../../../domain/facts/importance.js";
import { EXHIBIT_TYPES, FACT_TYPES, IMPORTANCE_SIGNALS, POSITION_TYPES } from "../../../../domain/facts/value-objects/index.js";
import { LAYOUT_BLOCK_KINDS } from "../../../../domain/sources/page-version.js";
import { DIFFICULTIES, QUESTION_TYPES, type QuestionType } from "../../../../public/catalogue-contract/question-types.js";

/** Building blocks shared by the task output schemas. Coordinates are relative (0–1). */
const unit = z.number().min(0).max(1);
export const Region = z.object({ x: unit, y: unit, width: unit, height: unit });
export const LayoutBlock = z.object({ kind: z.enum(LAYOUT_BLOCK_KINDS), text: z.string(), region: Region });
export const QualityReport = z.object({
  legibility: unit,
  issues: z.array(z.object({ kind: z.enum(["blur", "skew", "glare", "cut_off"]), severe: z.boolean() })),
});
export const FactType = z.enum(FACT_TYPES);
export const PositionType = z.enum(POSITION_TYPES);
export const ImportanceSignal = z.enum(IMPORTANCE_SIGNALS);
export const ExhibitType = z.enum(EXHIBIT_TYPES);
export const LinkType = z.enum(LINK_TYPES);
export const ImportanceTier = z.enum(IMPORTANCE_TIERS);
export const QuestionTypeSchema = z.enum(Object.keys(QUESTION_TYPES) as [QuestionType, ...QuestionType[]]);
export const Difficulty = z.enum(DIFFICULTIES);
export const CoreChange = z.object({ statement: z.string().min(1), paraphrases: z.array(z.string().min(1)).min(1).max(2), keyTerms: z.array(z.string()) });

const Item = z.object({ id: z.string().min(1), text: z.string() });
export const QuestionBody = z.object({
  prompt: z.string().min(1),
  options: z.array(Item).optional(),
  matchLeft: z.array(Item).optional(),
  matchRight: z.array(Item).optional(),
  orderItems: z.array(Item).optional(),
  statement: z.string().optional(),
});
export const ModelAnswer = z.object({ text: z.string().min(1), citedFactIds: z.array(z.string()) });
export const AnswerKey = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("choice"), correctOptionIds: z.array(z.string()).min(1) }),
  z.object({ kind: z.literal("true_false"), correctValue: z.boolean() }),
  z.object({
    kind: z.literal("blank"),
    blanks: z.array(z.object({ acceptedAnswers: z.array(z.string()).min(1), spelling: z.enum(["exact", "tolerant"]).optional() })).min(1),
  }),
  z.object({ kind: z.literal("matching"), pairs: z.array(z.object({ leftId: z.string(), rightId: z.string() })).min(2) }),
  z.object({ kind: z.literal("ordering"), sequence: z.array(z.string()).min(2) }),
]);
