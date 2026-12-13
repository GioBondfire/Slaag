import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import type { AiTaskKind } from "../../../domain/ai-work/ai-routing-table.js";
import { commit, type Deps } from "../../deps.js";
import { dispatchQueued } from "../../services/ai-dispatch.js";

/** A Record… use case for one task kind, applied to a collected task (done or failed). */
export type AiResultRecorder = (taskId: string) => Promise<unknown>;
export type AiResultRecorders = Partial<Record<AiTaskKind, AiResultRecorder>>;

/**
 * The polling job: collects finished results from ContentAI, stores each outcome on its AiTask
 * (results arrive in any order and at least once), acknowledges them, then applies each one with
 * its task kind's Record… use case. Shadow results are only stored (provider comparison).
 * Also re-applies results stored but not yet recorded (a crash between store and record), and
 * re-dispatches tasks left queued (a crash between commit and submit). Job.
 */
export const collectAiResults =
  (deps: Deps, recorders: AiResultRecorders) =>
  async (input: { actor: Actor; limit?: number }): Promise<{ collected: number; recorded: number; failedToRecord: string[] }> => {
    requireSystem(input.actor);
    // Called every few seconds by the worker: with nothing outstanding, don't ask the provider.
    if (!(await deps.uow.run((ctx) => ctx.repos.content.aiTasks.hasOutstanding()))) return { collected: 0, recorded: 0, failedToRecord: [] };
    await dispatchQueued(deps);
    const results = await deps.ai.collect(input.limit ?? 100);
    const stored: string[] = [];
    for (const res of results) {
      await deps.uow.run(async (ctx) => {
        const task = await ctx.repos.content.aiTasks.find(res.taskId);
        if (!task) return; // unknown task (e.g. submitted by a rolled-back attempt): ack and drop
        const now = deps.clock.now();
        const changed =
          res.outcome.status === "done"
            ? task.complete(res.outcome.output, res.route, res.outcome.costMicroUsd, now)
            : task.fail(res.outcome.reason, res.outcome.failure, res.outcome.costMicroUsd, now, res.outcome.providerMessage);
        if (changed && task.routeRole === "shadow") task.markRecorded();
        if (changed) await commit(ctx, ctx.repos.content.aiTasks, task);
      });
      stored.push(res.taskId);
    }
    if (stored.length > 0) await deps.ai.acknowledge(stored);

    const pending = await deps.uow.run((ctx) => ctx.repos.content.aiTasks.listUnrecorded(input.limit ?? 100));
    let recorded = 0;
    const failedToRecord: string[] = [];
    for (const task of pending) {
      if (task.routeRole === "shadow") continue;
      const recorder = recorders[task.kind];
      if (!recorder) continue;
      try {
        await recorder(task.id);
        recorded++;
      } catch {
        // Left unrecorded; the next poll retries it. The job adapter logs the error.
        failedToRecord.push(task.id);
      }
    }
    return { collected: results.length, recorded, failedToRecord };
  };
