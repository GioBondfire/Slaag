import { actorRef, SYSTEM } from "../../../shared/kernel/actor.js";
import type { AiTaskKind } from "../../domain/ingestion/ai-routing-table.js";
import { AiTask } from "../../domain/ingestion/ai-task.js";
import { type Ctx, commit, type Deps } from "../deps.js";
import type { TaskInput, Urgency } from "../ports/content-ai.js";

/**
 * Queues an AI task inside the current transaction. It is handed to ContentAI only after commit
 * (`dispatchQueued`), so a rolled-back operation never spends money; a sweep re-dispatches
 * anything left queued.
 */
export async function queueAiTask<K extends AiTaskKind>(
  ctx: Ctx,
  deps: Deps,
  t: { kind: K; subject: Record<string, string>; subjectKey: string; attempt: number; input: TaskInput<K>; context?: unknown; urgency: Urgency },
): Promise<AiTask> {
  const task = AiTask.submit({ ...t, context: t.context ?? null }, deps.clock.now());
  const existing = await ctx.repos.content.aiTasks.find(task.id);
  if (existing) return existing;
  await commit(ctx, ctx.repos.content.aiTasks, task);
  return task;
}

/** Hands queued tasks to ContentAI and records the route (and any shadow task) for each. */
export async function dispatchQueued(deps: Deps, taskIds?: readonly string[]): Promise<number> {
  const queued = await deps.uow.run(async (ctx) =>
    taskIds
      ? (await Promise.all(taskIds.map((id) => ctx.repos.content.aiTasks.find(id)))).filter((t): t is AiTask => t?.status === "queued")
      : ctx.repos.content.aiTasks.listQueued(100),
  );
  let dispatched = 0;
  for (const task of queued) {
    const submission = await deps.ai.submit({ taskId: task.id, kind: task.kind, input: task.input as never }, task.urgency);
    await deps.uow.run(async (ctx) => {
      const fresh = await ctx.repos.content.aiTasks.load(task.id);
      fresh.markSubmitted(submission.route);
      await commit(ctx, ctx.repos.content.aiTasks, fresh);
      if (submission.shadow) {
        const shadow = AiTask.submit(
          {
            kind: task.kind,
            subject: task.subject,
            subjectKey: task.id,
            attempt: task.attempt,
            input: null,
            context: null,
            urgency: task.urgency,
            routeRole: "shadow",
            championTaskId: task.id,
            route: submission.shadow.route,
            id: submission.shadow.taskId,
          },
          deps.clock.now(),
        );
        if (!(await ctx.repos.content.aiTasks.find(shadow.id))) await commit(ctx, ctx.repos.content.aiTasks, shadow);
      }
    });
    dispatched++;
  }
  return dispatched;
}

/** Runs work in one transaction, then dispatches the AI tasks it queued. */
export async function withAiDispatch<T>(deps: Deps, work: (ctx: Ctx, queue: (task: AiTask) => void) => Promise<T>): Promise<T> {
  const ids: string[] = [];
  const result = await deps.uow.run((ctx) => work(ctx, (t) => ids.push(t.id)));
  if (ids.length > 0) await dispatchQueued(deps, ids);
  return result;
}

export const SYSTEM_REF = actorRef(SYSTEM("content-pipeline"));
