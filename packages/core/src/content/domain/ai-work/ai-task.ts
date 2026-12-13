import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import type { MicroUsd } from "../../../shared/kernel/money.js";
import type { AiTaskKind } from "./ai-routing-table.js";
import type { AiRoute } from "./provenance.js";

export type AiTaskStatus = "queued" | "submitted" | "done" | "failed" | "recorded" | "ignored";

export interface AiTaskState {
  /** Deterministic: `${kind}:${subjectKey}:${attempt}`, so recording is idempotent per attempt. */
  id: string;
  kind: AiTaskKind;
  /** What the task is about (page version, generation unit, item…) as plain IDs. */
  subject: Record<string, string>;
  attempt: number;
  /** The task input sent to ContentAI. */
  input: unknown;
  /** Extra data carried to the recording step (e.g. pending drafts between generation checks). */
  context: unknown;
  urgency: "batch" | "real_time";
  route: AiRoute | null;
  routeRole: "champion" | "shadow";
  /** For a shadow task: the champion task it shadows. */
  championTaskId: string | null;
  status: AiTaskStatus;
  output: unknown;
  failure: { reason: string; kind: "transient_ai" | "charged_ai"; providerMessage?: string } | null;
  costMicroUsd: MicroUsd;
  submittedAt: Date;
  collectedAt: Date | null;
}

/** A submitted AI task and its outcome: the record behind provenance, cost and out-of-order results. */
export class AiTask extends AggregateRoot<AiTaskState> {
  static restore(s: AiTaskState, r: number): AiTask {
    return new AiTask(s, r);
  }
  static taskId(kind: AiTaskKind, subjectKey: string, attempt: number): string {
    return `${kind}:${subjectKey}:${attempt}`;
  }
  static submit(
    s: Pick<AiTaskState, "kind" | "subject" | "attempt" | "input" | "context" | "urgency"> & {
      subjectKey: string;
      routeRole?: "champion" | "shadow";
      championTaskId?: string;
      route?: AiRoute;
      /** Explicit ID (shadow tasks use the ID the adapter gave them). */
      id?: string;
    },
    at: Date,
  ): AiTask {
    const role = s.routeRole ?? "champion";
    const id = s.id ?? AiTask.taskId(s.kind, s.subjectKey, s.attempt) + (role === "shadow" ? "#shadow" : "");
    return new AiTask(
      {
        id,
        kind: s.kind,
        subject: s.subject,
        attempt: s.attempt,
        input: s.input,
        context: s.context,
        urgency: s.urgency,
        route: s.route ?? null,
        routeRole: role,
        championTaskId: s.championTaskId ?? null,
        status: role === "shadow" ? "submitted" : "queued",
        output: null,
        failure: null,
        costMicroUsd: 0,
        submittedAt: at,
        collectedAt: null,
      },
      0,
    );
  }

  get kind() {
    return this.state.kind;
  }
  get subject() {
    return this.state.subject;
  }
  get attempt() {
    return this.state.attempt;
  }
  get input() {
    return this.state.input;
  }
  get context() {
    return this.state.context;
  }
  get status() {
    return this.state.status;
  }
  get output() {
    return this.state.output;
  }
  get route() {
    return this.state.route;
  }
  get routeRole() {
    return this.state.routeRole;
  }
  get costMicroUsd() {
    return this.state.costMicroUsd;
  }
  get failure() {
    return this.state.failure;
  }
  get urgency() {
    return this.state.urgency;
  }

  get championTaskId() {
    return this.state.championTaskId;
  }

  /** Handed to ContentAI (after the transaction that queued it committed). */
  markSubmitted(route: AiRoute): void {
    if (this.state.status !== "queued") return;
    this.state.status = "submitted";
    this.state.route = route;
  }

  /** Stores a collected result. Ignored (returns false) if the task already has an outcome. */
  complete(output: unknown, route: AiRoute, cost: MicroUsd, at: Date): boolean {
    if (this.state.status !== "submitted" && this.state.status !== "queued") return false;
    this.state.status = "done";
    this.state.output = output;
    this.state.route = route;
    this.state.costMicroUsd = cost;
    this.state.collectedAt = at;
    return true;
  }

  fail(reason: string, kind: "transient_ai" | "charged_ai", cost: MicroUsd, at: Date, providerMessage?: string): boolean {
    if (this.state.status !== "submitted" && this.state.status !== "queued") return false;
    this.state.status = "failed";
    this.state.failure = { reason, kind, ...(providerMessage ? { providerMessage } : {}) };
    this.state.costMicroUsd = cost;
    this.state.collectedAt = at;
    return true;
  }

  /** The Record… use case has applied the result. */
  markRecorded(): void {
    invariant(this.state.status === "done" || this.state.status === "failed" || this.state.status === "recorded", "error.ai_task.not_collected");
    this.state.status = "recorded";
  }

  /** The result no longer applies (e.g. the page version was superseded). */
  markIgnored(): void {
    this.state.status = "ignored";
  }
}
