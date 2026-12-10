import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { ContentSettings } from "../content-settings.js";
import { contentEvent } from "../events.js";
import type { ItemKind } from "./versioned-item.js";

/** One auto-approved item drawn into the curator's spot-check queue. */
export interface SpotCheckState {
  id: string;
  itemKind: ItemKind;
  itemId: string;
  version: number;
  sourceDocumentId: string;
  drawnAt: Date;
  result: { verdict: "pass" | "fail"; by: ActorRef; at: Date; errorType?: string } | null;
}

export class SpotCheck extends AggregateRoot<SpotCheckState> {
  static restore(s: SpotCheckState, r: number): SpotCheck {
    return new SpotCheck(s, r);
  }
  static draw(id: string, s: Omit<SpotCheckState, "id" | "result">): SpotCheck {
    return new SpotCheck({ id, ...s, result: null }, 0);
  }
  get itemKind() {
    return this.state.itemKind;
  }
  get itemId() {
    return this.state.itemId;
  }
  get version() {
    return this.state.version;
  }
  get sourceDocumentId() {
    return this.state.sourceDocumentId;
  }
  get result() {
    return this.state.result;
  }
  recordResult(verdict: "pass" | "fail", by: ActorRef, at: Date, errorType?: string): void {
    invariant(this.state.result === null, "error.spot_check.already_recorded");
    this.state.result = { verdict, by, at, ...(errorType ? { errorType } : {}) };
  }
}

export interface SpotCheckTallyState {
  /** `${sourceDocumentId}:${itemKind}` */
  id: string;
  sourceDocumentId: string;
  itemKind: ItemKind;
  lifetime: { passed: number; failed: number };
  /** Checks since auto-approval was last resumed; the pause rule is judged on this window. */
  window: { passed: number; failed: number };
  autoApprovalPaused: { by: "automatic" | "curator"; at: Date } | null;
}

/**
 * Measured error rate of auto-approved items per textbook and item kind, and the automatic pause
 * (AC-C34): above 5% over at least 20 checks, auto-approval for that kind on that textbook pauses
 * until a curator resumes it. A curator can also pause by hand. Resuming starts a new window.
 */
export class SpotCheckTally extends AggregateRoot<SpotCheckTallyState> {
  static restore(s: SpotCheckTallyState, r: number): SpotCheckTally {
    return new SpotCheckTally(s, r);
  }
  static tallyId(sourceDocumentId: string, itemKind: ItemKind): string {
    return `${sourceDocumentId}:${itemKind}`;
  }
  static start(sourceDocumentId: string, itemKind: ItemKind): SpotCheckTally {
    return new SpotCheckTally(
      {
        id: SpotCheckTally.tallyId(sourceDocumentId, itemKind),
        sourceDocumentId,
        itemKind,
        lifetime: { passed: 0, failed: 0 },
        window: { passed: 0, failed: 0 },
        autoApprovalPaused: null,
      },
      0,
    );
  }

  get paused(): boolean {
    return this.state.autoApprovalPaused !== null;
  }

  get errorRate(): number {
    const { passed, failed } = this.state.lifetime;
    return passed + failed === 0 ? 0 : failed / (passed + failed);
  }

  get windowErrorRate(): number {
    const { passed, failed } = this.state.window;
    return passed + failed === 0 ? 0 : failed / (passed + failed);
  }

  record(verdict: "pass" | "fail", at: Date): void {
    const key = verdict === "pass" ? "passed" : "failed";
    this.state.lifetime[key]++;
    this.state.window[key]++;
    const checks = this.state.window.passed + this.state.window.failed;
    const { pauseErrorRate, pauseMinimumChecks } = ContentSettings.review;
    if (!this.paused && checks >= pauseMinimumChecks && this.windowErrorRate > pauseErrorRate) {
      this.state.autoApprovalPaused = { by: "automatic", at };
      this.raise(
        contentEvent("AutoApprovalPaused", at, {
          sourceDocumentId: this.state.sourceDocumentId,
          itemKind: this.state.itemKind,
          errorRate: this.windowErrorRate,
          checks,
        }),
      );
    }
  }

  pauseByHand(at: Date): void {
    if (this.paused) return;
    this.state.autoApprovalPaused = { by: "curator", at };
    this.raise(
      contentEvent("AutoApprovalPaused", at, {
        sourceDocumentId: this.state.sourceDocumentId,
        itemKind: this.state.itemKind,
        errorRate: this.windowErrorRate,
        checks: this.state.window.passed + this.state.window.failed,
      }),
    );
  }

  resume(at: Date): void {
    if (!this.paused) return;
    this.state.autoApprovalPaused = null;
    this.state.window = { passed: 0, failed: 0 };
    this.raise(contentEvent("AutoApprovalResumed", at, { sourceDocumentId: this.state.sourceDocumentId, itemKind: this.state.itemKind }));
  }
}
