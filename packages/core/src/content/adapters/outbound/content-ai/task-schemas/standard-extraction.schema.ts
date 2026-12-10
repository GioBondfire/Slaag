import { z } from "zod";
import type { TaskOutput } from "../../../../application/ports/content-ai.js";

export const StandardExtractionOutput = z.object({
  nodes: z.array(
    z.object({
      key: z.string().min(1),
      parentKey: z.string().nullable(),
      level: z.number().int().min(1),
      title: z.string().min(1),
      description: z.string(),
      contentItems: z.array(z.string()),
      matchNodeId: z.string().nullable(),
    }),
  ),
}) satisfies z.ZodType<TaskOutput<"standard_extraction">>;
