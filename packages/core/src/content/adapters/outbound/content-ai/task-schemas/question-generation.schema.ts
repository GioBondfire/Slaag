import { z } from "zod";
import type { TaskOutput } from "../../../../application/ports/content-ai.js";
import { WrittenRubricV1 } from "../../../../public/catalogue-contract/rubric-v1.js";
import { AnswerKey, Difficulty, ModelAnswer, QuestionBody, QuestionTypeSchema } from "./shared.js";

export const GeneratedQuestion = z.object({
  type: QuestionTypeSchema,
  difficulty: Difficulty,
  factIds: z.array(z.string()).min(1),
  body: QuestionBody,
  answerKey: AnswerKey.nullable(),
  writtenRubric: WrittenRubricV1.nullable(),
  modelAnswer: ModelAnswer,
});

export const QuestionGenerationOutput = z.object({ questions: z.array(GeneratedQuestion) }) satisfies z.ZodType<TaskOutput<"question_generation">>;
