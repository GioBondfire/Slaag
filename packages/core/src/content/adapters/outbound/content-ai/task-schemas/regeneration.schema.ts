import { z } from "zod";
import type { TaskOutput } from "../../../../application/ports/content-ai.js";
import { WrittenRubricV1 } from "../../../../public/catalogue-contract/rubric-v1.js";
import { AnswerKey, CoreChange, ModelAnswer, QuestionBody } from "./shared.js";

export const RegenerationOutput = z.object({
  core: CoreChange.nullable(),
  question: z
    .object({ body: QuestionBody, modelAnswer: ModelAnswer, writtenRubric: WrittenRubricV1.nullable(), answerKey: AnswerKey.nullable() })
    .nullable(),
}) satisfies z.ZodType<TaskOutput<"regeneration">>;
