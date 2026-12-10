import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";

/** AI review (year-1 default) or curator review, per textbook or subject (AC-C34). */
export type ReviewerModeValue = "ai_review" | "curator_review";

export type ReviewerModeScope = { kind: "source_document"; sourceDocumentId: string } | { kind: "subject"; subject: string };

export const reviewerModeId = (scope: ReviewerModeScope): string =>
  scope.kind === "source_document" ? `source:${scope.sourceDocumentId}` : `subject:${scope.subject}`;

export interface ReviewerModeState {
  id: string;
  scope: ReviewerModeScope;
  mode: ReviewerModeValue;
  setBy: ActorRef;
  setAt: Date;
}

export class ReviewerMode extends AggregateRoot<ReviewerModeState> {
  static restore(s: ReviewerModeState, r: number): ReviewerMode {
    return new ReviewerMode(s, r);
  }
  static set(scope: ReviewerModeScope, mode: ReviewerModeValue, by: ActorRef, at: Date): ReviewerMode {
    return new ReviewerMode({ id: reviewerModeId(scope), scope, mode, setBy: by, setAt: at }, 0);
  }
  get mode(): ReviewerModeValue {
    return this.state.mode;
  }
  change(mode: ReviewerModeValue, by: ActorRef, at: Date): void {
    this.state.mode = mode;
    this.state.setBy = by;
    this.state.setAt = at;
  }

  /** A textbook's own setting beats its subject's; with neither, AI review (year-1 default). */
  static resolve(sourceSetting: ReviewerModeValue | undefined, subjectSetting: ReviewerModeValue | undefined): ReviewerModeValue {
    return sourceSetting ?? subjectSetting ?? "ai_review";
  }
}
