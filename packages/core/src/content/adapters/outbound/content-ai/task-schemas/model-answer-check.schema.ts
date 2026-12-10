import { z } from "zod";
import type { TaskOutput } from "../../../../application/ports/content-ai.js";

export const ModelAnswerCheckOutput = z.object({
  results: z.array(z.object({ key: z.string(), onlyFromFacts: z.boolean(), reason: z.string().nullable() })),
}) satisfies z.ZodType<TaskOutput<"model_answer_check">>;
