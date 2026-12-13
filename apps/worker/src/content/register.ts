import { COLLECT_AI_RESULTS_JOB, collectAiResultsJob, contentEventHandlers, RUN_DUE_RETRIES_JOB, runDueRetriesJob } from "@slaag/core/content/worker";
import { type DeliveredEventHandler, OutboxRelay } from "@slaag/core/shared/adapters";
import type { WorkerDeps } from "../composition.js";

/**
 * Content's background wiring: its scheduled jobs and its event handlers on the outbox relay.
 * Returns the relay and the AI-result collector, which main.ts also runs in its own loop.
 */
export async function registerContent(deps: WorkerDeps): Promise<{ relay: OutboxRelay; collectAiResults: () => Promise<unknown> }> {
  const { jobs, content } = deps;
  const collect = collectAiResultsJob(content);
  // Fallback for the 5-second loop in main.ts (a pg-boss schedule runs at most once a minute).
  await jobs.handle(COLLECT_AI_RESULTS_JOB, collect);
  await jobs.schedule(COLLECT_AI_RESULTS_JOB, "* * * * *", {});
  await jobs.handle(RUN_DUE_RETRIES_JOB, runDueRetriesJob(content));
  await jobs.schedule(RUN_DUE_RETRIES_JOB, "* * * * *", {});
  // v1: one relay in-process for every context's handlers (fan-out through pg-boss is left).
  const relay = new OutboxRelay(deps.db, contentEventHandlers(content) as Record<string, DeliveredEventHandler[]>);
  return { relay, collectAiResults: collect };
}
