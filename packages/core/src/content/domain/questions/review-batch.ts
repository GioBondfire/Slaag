import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { type RandomSource, sample } from "../../../shared/kernel/random.js";
import { ContentSettings } from "../content-settings.js";
import { contentEvent } from "../events.js";

export type SampleVerdict = "pass" | "fail";

export interface ReviewBatchState {
  id: string;
  generationRunId: string;
  sourceDocumentId: string;
  questionIds: string[];
  sampleIds: string[];
  verdicts: Record<string, SampleVerdict>;
  status: "open" | "passed" | "failed";
  openedAt: Date;
  closedAt: Date | null;
}

/**
 * Gate 2 under curator review (AC-C18): one batch per generation run and source document, holding
 * that run's mechanical questions for that source. A random 10% sample, rounded up, at least 5
 * (a batch of 5 or fewer is reviewed in full); ≥95% pass → every question approved; otherwise the
 * whole batch goes to full review. None of them go live before the batch passes.
 */
export class ReviewBatch extends AggregateRoot<ReviewBatchState> {
  static restore(s: ReviewBatchState, r: number): ReviewBatch {
    return new ReviewBatch(s, r);
  }

  static sampleSize(n: number): number {
    const { batchSampleRate, batchMinimumSample } = ContentSettings.review;
    if (n <= batchMinimumSample) return n;
    return Math.max(batchMinimumSample, Math.ceil(n * batchSampleRate));
  }

  static batchId(generationRunId: string, sourceDocumentId: string): string {
    return `batch_${generationRunId}_${sourceDocumentId}`;
  }

  static open(generationRunId: string, sourceDocumentId: string, questionIds: string[], random: RandomSource, at: Date): ReviewBatch {
    invariant(questionIds.length > 0, "error.review_batch.empty");
    const sampleIds = sample(questionIds, ReviewBatch.sampleSize(questionIds.length), random);
    return new ReviewBatch(
      {
        id: ReviewBatch.batchId(generationRunId, sourceDocumentId),
        generationRunId,
        sourceDocumentId,
        questionIds,
        sampleIds,
        verdicts: {},
        status: "open",
        openedAt: at,
        closedAt: null,
      },
      0,
    );
  }

  get status() {
    return this.state.status;
  }
  get questionIds(): readonly string[] {
    return this.state.questionIds;
  }
  get sampleIds(): readonly string[] {
    return this.state.sampleIds;
  }
  isSampled(questionId: string): boolean {
    return this.state.sampleIds.includes(questionId);
  }

  recordVerdict(questionId: string, verdict: SampleVerdict): void {
    invariant(this.state.status === "open", "error.review_batch.closed");
    invariant(this.isSampled(questionId), "error.review_batch.not_sampled", { questionId });
    this.state.verdicts[questionId] = verdict;
  }

  get allSampledReviewed(): boolean {
    return this.state.sampleIds.every((id) => this.state.verdicts[id] !== undefined);
  }

  get passRate(): number {
    const v = Object.values(this.state.verdicts);
    return v.length === 0 ? 0 : v.filter((x) => x === "pass").length / v.length;
  }

  /** Closes once every sampled question has a verdict. Returns the outcome, or null if not ready. */
  close(at: Date): "passed" | "failed" | null {
    if (this.state.status !== "open") return this.state.status;
    if (!this.allSampledReviewed) return null;
    const passed = this.passRate >= ContentSettings.review.batchPassRate;
    this.state.status = passed ? "passed" : "failed";
    this.state.closedAt = at;
    this.raise(contentEvent(passed ? "ReviewBatchPassed" : "ReviewBatchFailed", at, { reviewBatchId: this.id }));
    return this.state.status;
  }
}
