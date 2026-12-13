import { z } from "zod";
import type { TaskOutput } from "../content-ai.js";

export const AiReviewOutput = z.object({
  verdict: z.enum(["confident", "doubtful"]),
  reasons: z.array(z.string()),
}) satisfies z.ZodType<TaskOutput<"ai_review">>;
