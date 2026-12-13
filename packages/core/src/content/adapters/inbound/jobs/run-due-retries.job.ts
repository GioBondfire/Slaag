import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { ContentApplication } from "../../../application/content-application.js";

export const RUN_DUE_RETRIES_JOB = "content.run-due-retries";

/**
 * Scheduled every minute in apps/worker: resubmits failed pipeline steps whose automatic retry is
 * due (RetryPolicy's delay: 1 min → 10 min → 1 h). The schedule is stored on the page version
 * (`retryAt`), so no retry is lost if the worker is down; the sweep catches up when it returns.
 */
export const runDueRetriesJob = (content: ContentApplication) => async () => content.runDueRetries({ actor: SYSTEM("content-pipeline") });
