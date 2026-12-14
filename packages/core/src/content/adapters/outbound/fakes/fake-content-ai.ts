import type { MicroUsd } from "../../../../shared/kernel/money.js";
import type { AiProviderHold, CollectedResult, ContentAI, ContentAiTask, Submission, TaskInput, TaskOutput, Urgency } from "../../../application/ports/content-ai.js";
import type { AiTaskKind } from "../../../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../../../domain/ai-work/provenance.js";

export type FakeResponse<K extends AiTaskKind> = TaskOutput<K> | { fail: "transient_ai" | "charged_ai"; reason: string };
export type FakeResponders = { [K in AiTaskKind]?: (input: TaskInput<K>, taskId: string) => FakeResponse<K> };

export const FAKE_ROUTE: AiRoute = { provider: "fake", model: "fake-model", promptVersion: "v1" };
export const FAKE_SHADOW_ROUTE: AiRoute = { provider: "fake", model: "fake-shadow", promptVersion: "v1" };

/**
 * Scriptable ContentAI: each task kind answers through a responder function at collect time.
 * Results are returned until acknowledged (at-least-once), in submission order unless `shuffle`
 * is called. A kind listed in `shadowKinds` also gets a shadow task. Costs a fixed amount per task.
 */
export class FakeContentAI implements ContentAI {
  readonly submitted: { task: ContentAiTask; urgency: Urgency }[] = [];
  private pending: ContentAiTask[] = [];
  private finished = new Map<string, CollectedResult>();
  shadowKinds: AiTaskKind[] = [];
  costPerTask: MicroUsd = 1_000;
  /** Set to simulate a provider holding work; `resume` clears it. */
  hold: AiProviderHold | null = null;

  constructor(public responders: FakeResponders = {}) {}

  async submit<K extends AiTaskKind>(task: ContentAiTask<K>, urgency: Urgency): Promise<Submission> {
    if (!this.submitted.some((s) => s.task.taskId === task.taskId)) {
      this.submitted.push({ task, urgency });
      this.pending.push(task);
    }
    const shadow = this.shadowKinds.includes(task.kind) ? { taskId: `${task.taskId}#shadow`, route: FAKE_SHADOW_ROUTE } : null;
    if (shadow) this.pending.push({ ...task, taskId: shadow.taskId });
    return { taskId: task.taskId, route: FAKE_ROUTE, shadow };
  }

  /** Tasks submitted but not yet collected, by kind. */
  pendingOf(kind: AiTaskKind): ContentAiTask[] {
    return this.pending.filter((t) => t.kind === kind);
  }

  async collect(limit = 100): Promise<CollectedResult[]> {
    for (const task of this.pending.splice(0)) {
      const responder = this.responders[task.kind] as ((i: unknown, id: string) => FakeResponse<AiTaskKind>) | undefined;
      const shadow = task.taskId.endsWith("#shadow");
      const route = shadow ? FAKE_SHADOW_ROUTE : FAKE_ROUTE;
      const base = { taskId: task.taskId, kind: task.kind, route, routeRole: shadow ? ("shadow" as const) : ("champion" as const) };
      if (!responder) {
        this.finished.set(task.taskId, { ...base, outcome: { status: "failed", reason: "no_responder", failure: "charged_ai", costMicroUsd: this.costPerTask } });
        continue;
      }
      const res = responder(task.input, task.taskId);
      this.finished.set(
        task.taskId,
        res && typeof res === "object" && "fail" in res
          ? { ...base, outcome: { status: "failed", reason: res.reason, failure: res.fail, costMicroUsd: res.fail === "transient_ai" ? 0 : this.costPerTask } }
          : { ...base, outcome: { status: "done", output: res, costMicroUsd: this.costPerTask } },
      );
    }
    return [...this.finished.values()].slice(0, limit);
  }

  async acknowledge(taskIds: readonly string[]): Promise<void> {
    for (const id of taskIds) this.finished.delete(id);
  }

  async estimateCost(_kind: AiTaskKind, count: number): Promise<MicroUsd> {
    return count * this.costPerTask;
  }

  async holds(): Promise<AiProviderHold[]> {
    return this.hold ? [this.hold] : [];
  }

  async resume(provider: string): Promise<void> {
    if (this.hold?.provider === provider) this.hold = null;
  }
}
