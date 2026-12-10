import { z } from "zod";
import type { TaskOutput } from "../../../../application/ports/content-ai.js";

export const DuplicateQuestionCheckOutput = z.object({
  duplicates: z.array(z.object({ key: z.string(), similarTo: z.string() })),
}) satisfies z.ZodType<TaskOutput<"duplicate_question_check">>;
