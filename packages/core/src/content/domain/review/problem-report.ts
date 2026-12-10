import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { ContentSettings } from "../content-settings.js";

export interface ProblemReportState {
  id: string;
  questionId: string;
  questionVersion: number;
  reporterRole: "parent" | "child";
  reporterId: string;
  reason: string;
  status: "open" | "resolved";
  reportedAt: Date;
  resolution: { by: ActorRef; at: Date; outcome: "released" | "edited" | "retired" } | null;
}

/** A parent's or child's report on a question version (AC-C21). */
export class ProblemReport extends AggregateRoot<ProblemReportState> {
  static restore(s: ProblemReportState, r: number): ProblemReport {
    return new ProblemReport(s, r);
  }
  static file(id: string, s: Omit<ProblemReportState, "id" | "status" | "resolution">): ProblemReport {
    invariant(s.reason.trim().length > 0, "error.problem_report.reason_empty");
    return new ProblemReport({ id, ...s, status: "open", resolution: null }, 0);
  }
  get questionId() {
    return this.state.questionId;
  }
  get isOpen() {
    return this.state.status === "open";
  }
  resolve(outcome: "released" | "edited" | "retired", by: ActorRef, at: Date): void {
    if (!this.isOpen) return;
    this.state.status = "resolved";
    this.state.resolution = { by, at, outcome };
  }

  /** ≥3 open reports on one question place a hold. */
  static thresholdReached(openReports: number): boolean {
    return openReports >= ContentSettings.review.problemReportHoldThreshold;
  }
}
