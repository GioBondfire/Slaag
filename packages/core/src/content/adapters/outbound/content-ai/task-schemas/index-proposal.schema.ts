import { z } from "zod";
import type { TaskOutput } from "../../../../application/ports/content-ai.js";
import { IndexLevelSchema } from "./levels.js";

export const IndexProposalOutput = z.object({
  nodes: z.array(
    z.object({
      key: z.string().min(1),
      parentKey: z.string().nullable(),
      level: IndexLevelSchema,
      title: z.string().min(1),
      pageFrom: z.number().int().nullable(),
      pageTo: z.number().int().nullable(),
      standardRefs: z.array(z.object({ standardId: z.string(), nodeId: z.string() })),
    }),
  ),
}) satisfies z.ZodType<TaskOutput<"index_proposal">>;
