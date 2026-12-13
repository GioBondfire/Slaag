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
  /** The most recent checks (newest last, at most `errorRateWindow`), since auto-approval was last resumed. */
  recent: ("pass" | "fail")[];
  autoApprovalPaused: { by: "automatic" | "curator"; at: Date } | null;
  /** When the error rate was last healthy; items auto-approved since then are listed for re-check on a pause. */
  lastHealthyAt: Date | null;
}

/**
 * Measured error rate of auto-approved items per textbook and item kind, and the automatic pause
 * (AC-C34, R13): the rate is counted over the last 50 spot checks; above 5% with at least 20 checks,
 * auto-approval for that kind on that textbook pauses until a curator resumes it. A curator can also
 * pause by hand. Resuming starts a new window (see CONTENT-IMPLEMENTATION.md).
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
        recent: [],
        autoApprovalPaused: null,
        lastHealthyAt: null,
      },
      0,
    );
  }

  get paused(): boolean {
    return this.state.autoApprovalPaused !== null;
  }

  /** Error rate over the last `errorRateWindow` checks. */
  get errorRate(): number {
    const r = this.state.recent;
    return r.length === 0 ? 0 : r.filter((v) => v === "fail").length / r.length;
  }
  get checksInWindow(): number {
    return this.state.recent.length;
  }
  get lastHealthyAt(): Date | null {
    return this.state.lastHealthyAt;
  }

  record(verdict: "pass" | "fail", at: Date): void {
    const key = verdict === "pass" ? "passed" : "failed";
    this.state.lifetime[key]++;
    const { pauseErrorRate, pauseMinimumChecks, errorRateWindow } = ContentSettings.review;
    this.state.recent = [...this.state.recent, verdict].slice(-errorRateWindow);
    const checks = this.state.recent.length;
    const unhealthy = checks >= pauseMinimumChecks && this.errorRate > pauseErrorRate;
    if (!unhealthy) this.state.lastHealthyAt = at;
    if (!this.paused && unhealthy) {
      this.state.autoApprovalPaused = { by: "automatic", at };
      this.raise(
        contentEvent("AutoApprovalPaused", at, {
          sourceDocumentId: this.state.sourceDocumentId,
          itemKind: this.state.itemKind,
          errorRate: this.errorRate,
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
        errorRate: this.errorRate,
        checks: this.state.recent.length,
      }),
    );
  }

  resume(at: Date): void {
    if (!this.paused) return;
    this.state.autoApprovalPaused = null;
    this.state.recent = [];
    this.raise(contentEvent("AutoApprovalResumed", at, { sourceDocumentId: this.state.sourceDocumentId, itemKind: this.state.itemKind }));
  }
}
