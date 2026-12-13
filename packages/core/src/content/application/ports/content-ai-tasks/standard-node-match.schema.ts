import { z } from "zod";
import type { TaskOutput } from "../content-ai.js";

export const StandardNodeMatchOutput = z.object({
  matches: z.array(z.object({ key: z.string(), nodeId: z.string().nullable() })),
}) satisfies z.ZodType<TaskOutput<"standard_node_match">>;
