import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { ContentSettings } from "../content-settings.js";

/** Who reported: the brand, the paying account and, when a child reported, the child (R15). */
export interface Reporter {
  brand: string;
  accountId: string;
  childId: string | null;
  role: "parent" | "child";
}

export type ProblemReportOutcome = "released" | "edited" | "retired" | "fixed";

export interface ProblemReportState {
  id: string;
  questionId: string;
  questionVersion: number;
  reporter: Reporter;
  /** The Prep session the question version was served in (R15). */
  servedIn: string;
  /** The client's own ID for this report; a retried report with the same ID is ignored (R17). */
  clientReportId: string;
  reason: string;
  status: "open" | "resolved";
  reportedAt: Date;
  resolution: { by: ActorRef; at: Date; outcome: ProblemReportOutcome } | null;
}

/**
 * A parent's or child's report on a question version (AC-C21, R17). Open reports from at least 3
 * different accounts on one question version place a hold; one open report per account per
 * version; approving a corrected version closes the old version's open reports as fixed.
 */
export class ProblemReport extends AggregateRoot<ProblemReportState> {
  static restore(s: ProblemReportState, r: number): ProblemReport {
    return new ProblemReport(s, r);
  }
  static file(id: string, s: Omit<ProblemReportState, "id" | "status" | "resolution">): ProblemReport {
    invariant(s.reason.trim().length > 0, "error.problem_report.reason_empty");
    invariant(s.clientReportId.trim().length > 0, "error.problem_report.client_id_missing");
    return new ProblemReport({ id, ...s, status: "open", resolution: null }, 0);
  }
  get questionId() {
    return this.state.questionId;
  }
  get questionVersion() {
    return this.state.questionVersion;
  }
  get accountId() {
    return this.state.reporter.accountId;
  }
  get isOpen() {
    return this.state.status === "open";
  }
  resolve(outcome: ProblemReportOutcome, by: ActorRef, at: Date): void {
    if (!this.isOpen) return;
    this.state.status = "resolved";
    this.state.resolution = { by, at, outcome };
  }

  /** Open reports on one question version from at least 3 different accounts place a hold. */
  static thresholdReached(openReports: readonly ProblemReport[], version: number): boolean {
    const accounts = new Set(openReports.filter((r) => r.isOpen && r.questionVersion === version).map((r) => r.accountId));
    return accounts.size >= ContentSettings.review.problemReportHoldThreshold;
  }
}
