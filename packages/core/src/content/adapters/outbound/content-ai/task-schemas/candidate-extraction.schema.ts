import { z } from "zod";
import type { TaskOutput } from "../../../../application/ports/content-ai.js";
import { FactType, ImportanceSignal, ImportanceTier, LinkType, PositionType, Region } from "./shared.js";

export const CandidateExtractionOutput = z.object({
  candidates: z.array(
    z.object({
      key: z.string().min(1),
      statement: z.string().min(1),
      paraphrases: z.array(z.string().min(1)).min(1).max(2),
      factType: FactType,
      keyTerms: z.array(z.string()),
      verbatim: z.string().min(1),
      positionType: PositionType,
      signal: ImportanceSignal,
      importance: z.object({ tier: ImportanceTier, weight: z.number().min(0).max(100) }),
      region: Region,
      continuesOnNextPage: Region.nullable(),
      links: z.array(z.object({ type: LinkType, targetKey: z.string(), position: z.number().int().nullable() })),
    }),
  ),
}) satisfies z.ZodType<TaskOutput<"candidate_extraction">>;
