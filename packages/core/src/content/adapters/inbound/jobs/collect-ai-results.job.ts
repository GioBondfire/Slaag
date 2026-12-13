import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { ContentApplication } from "../../../application/content-application.js";

export const COLLECT_AI_RESULTS_JOB = "content.collect-ai-results";

/** Polling job (every minute in apps/worker): collect, store, acknowledge and record AI results. */
export const collectAiResultsJob = (content: ContentApplication) => async () =>
  content.collectAiResults({ actor: SYSTEM("content-ai-collector") });
