import type { ProviderAdapter, ProviderJob, ProviderResult, Usage } from "../content-ai/provider-adapter.js";

export type ScriptedAnswer = { output: unknown } | { fail: "transient" | "permanent"; message: string };

/** A provider adapter answering from a script; used to test the routing adapter and its contract. */
export class ScriptedProvider implements ProviderAdapter {
  readonly jobs: ProviderJob[] = [];
  private finished = new Map<string, ProviderResult>();
  usage: Usage = { inputTokens: 1_000, outputTokens: 500, cachedInputTokens: 0 };

  constructor(
    readonly provider: string,
    private readonly answer: (job: ProviderJob) => ScriptedAnswer,
  ) {}

  async submit(job: ProviderJob): Promise<void> {
    if (this.jobs.some((j) => j.taskId === job.taskId)) return;
    this.jobs.push(job);
    const a = this.answer(job);
    this.finished.set(job.taskId, {
      taskId: job.taskId,
      kind: job.kind,
      route: job.route,
      mode: job.mode,
      outcome: "output" in a ? { status: "done", output: a.output, usage: this.usage } : { status: "failed", transient: a.fail === "transient", message: a.message, usage: a.fail === "transient" ? null : this.usage },
    });
  }
  async collect(limit: number): Promise<ProviderResult[]> {
    return [...this.finished.values()].slice(0, limit);
  }
  async acknowledge(taskIds: readonly string[]): Promise<void> {
    for (const id of taskIds) this.finished.delete(id);
  }
}
