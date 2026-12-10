import { z } from "zod";
import type { TaskOutput } from "../../../../application/ports/content-ai.js";
import { ExhibitType, LayoutBlock, QualityReport, Region } from "./shared.js";

export const PageReadingOutput = z.object({
  printedPageNumber: z.number().int().min(0).nullable(),
  blocks: z.array(LayoutBlock),
  quality: QualityReport,
  exhibits: z.array(z.object({ type: ExhibitType, caption: z.string(), region: Region })),
}) satisfies z.ZodType<TaskOutput<"page_reading">>;
