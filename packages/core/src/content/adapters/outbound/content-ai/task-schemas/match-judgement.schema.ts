import { z } from "zod";
import type { TaskOutput } from "../../../../application/ports/content-ai.js";
import { CoreChange } from "./shared.js";

export const MatchJudgementOutput = z.object({
  judgements: z.array(
    z.object({
      candidateId: z.string(),
      verdict: z.enum(["new", "same", "same_with_core_change"]),
      factId: z.string().nullable(),
      anchorId: z.string().nullable(),
      coreChange: CoreChange.nullable(),
      reasoning: z.string(),
    }),
  ),
}) satisfies z.ZodType<TaskOutput<"match_judgement">>;
