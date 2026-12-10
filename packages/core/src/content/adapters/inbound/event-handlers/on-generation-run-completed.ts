import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { HandlerFactory } from "./types.js";

const actor = SYSTEM("content-review");

/** GenerationRunCompleted → OpenReviewBatches. */
export const onGenerationRunCompleted: HandlerFactory = (content) => ({
  GenerationRunCompleted: [async (e) => void (await content.openReviewBatches({ actor, generationRunId: e.payload.generationRunId }))],
});
