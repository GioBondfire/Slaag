import { describe, expect, it } from "vitest";
import { SequenceRandom } from "../../../shared/adapters/fakes/fakes.js";
import { T0 } from "../../test-support/builders.js";
import { ProblemReport } from "../questions/problem-report.js";
import { ReviewBatch } from "../questions/review-batch.js";
import { ReviewPolicies } from "./review-policies.js";
import { ReviewerMode } from "./reviewer-mode.js";
import { SpotCheckTally } from "./spot-check.js";

describe("ReviewBatch (AC-C18)", () => {
  it("samples 10% rounded up, at least 5; a batch of 5 or fewer in full", () => {
    expect(ReviewBatch.sampleSize(3)).toBe(3);
    expect(ReviewBatch.sampleSize(5)).toBe(5);
    expect(ReviewBatch.sampleSize(6)).toBe(5);
    expect(ReviewBatch.sampleSize(51)).toBe(6);
    expect(ReviewBatch.sampleSize(200)).toBe(20);
  });

  const ids = (n: number) => Array.from({ length: n }, (_, i) => `q${i}`);

  it("passes at ≥95% and only after every sampled question has a verdict", () => {
    const b = ReviewBatch.open("run", "src", ids(100), new SequenceRandom([0.3, 0.7, 0.1]), T0);
    expect(b.sampleIds).toHaveLength(10);
    b.sampleIds.slice(0, 9).forEach((q) => b.recordVerdict(q, "pass"));
    expect(b.close(T0)).toBeNull();
    b.recordVerdict(b.sampleIds[9] as string, "pass");
    expect(b.close(T0)).toBe("passed");
    expect(b.pullEvents().map((e) => e.type)).toEqual(["ReviewBatchPassed"]);
  });

  it("fails below 95%", () => {
    const b = ReviewBatch.open("run", "src", ids(10), new SequenceRandom([0.5]), T0);
    b.sampleIds.forEach((q, i) => b.recordVerdict(q, i === 0 ? "fail" : "pass"));
    expect(b.close(T0)).toBe("failed");
  });

  it("refuses verdicts on unsampled questions", () => {
    const b = ReviewBatch.open("run", "src", ids(100), new SequenceRandom([0]), T0);
    const unsampled = ids(100).find((q) => !b.isSampled(q)) as string;
    expect(() => b.recordVerdict(unsampled, "pass")).toThrow();
  });
});

describe("SpotCheckTally (AC-C34)", () => {
  it("pauses auto-approval above 5% over at least 20 checks, and resumes with a fresh window", () => {
    const t = SpotCheckTally.start("src", "question");
    for (let i = 0; i < 18; i++) t.record("pass", T0);
    t.record("fail", T0);
    expect(t.paused).toBe(false); // 19 checks
    t.record("fail", T0); // 20 checks, 10% errors
    expect(t.paused).toBe(true);
    expect(t.pullEvents().map((e) => e.type)).toEqual(["AutoApprovalPaused"]);
    t.resume(T0);
    t.record("fail", T0);
    expect(t.paused).toBe(false);
    expect(t.checksInWindow).toBe(1);
  });

  it("counts the error rate over the last 50 checks only (R13)", () => {
    const t = SpotCheckTally.start("src", "question");
    for (let i = 0; i < 3; i++) t.record("fail", T0);
    expect(t.paused).toBe(false); // fewer than 20 checks
    for (let i = 0; i < 50; i++) t.record("pass", T0);
    expect(t.errorRate).toBe(0); // the 3 failures fell out of the window
    expect(t.checksInWindow).toBe(50);
  });

  it("remembers when the rate was last healthy", () => {
    const t = SpotCheckTally.start("src", "question");
    const T1 = new Date(T0.getTime() + 1000);
    for (let i = 0; i < 19; i++) t.record("pass", T0);
    t.record("fail", T1);
    t.record("fail", new Date(T1.getTime() + 1000));
    expect(t.paused).toBe(true);
    expect(t.lastHealthyAt).toEqual(T1);
  });

  it("does not pause at exactly 5%", () => {
    const t = SpotCheckTally.start("src", "anchor");
    for (let i = 0; i < 19; i++) t.record("pass", T0);
    t.record("fail", T0);
    expect(t.paused).toBe(false);
  });
});

describe("ReviewPolicies", () => {
  it("routes by reviewer mode and question type", () => {
    expect(ReviewPolicies.route({ mode: "ai_review", itemKind: "question", questionType: "why", autoApprovalPaused: false })).toBe("ai_review");
    expect(ReviewPolicies.route({ mode: "ai_review", itemKind: "fact_core", autoApprovalPaused: true })).toBe("curator_queue");
    expect(ReviewPolicies.route({ mode: "curator_review", itemKind: "question", questionType: "multiple_choice", autoApprovalPaused: false })).toBe("review_batch");
    expect(ReviewPolicies.route({ mode: "curator_review", itemKind: "question", questionType: "why", autoApprovalPaused: false })).toBe("curator_queue");
  });

  it("spot-checks written questions at 20%", () => {
    expect(ReviewPolicies.spotCheckRate("question", "why")).toBe(0.2);
  });

  it("a textbook's reviewer mode beats its subject's; default AI review", () => {
    expect(ReviewerMode.resolve(undefined, undefined)).toBe("ai_review");
    expect(ReviewerMode.resolve("curator_review", "ai_review")).toBe("curator_review");
    expect(ReviewerMode.resolve(undefined, "curator_review")).toBe("curator_review");
  });
});

describe("ProblemReport", () => {
  const file = (n: number, accountId: string, version = 1) =>
    ProblemReport.file(`r${n}`, {
      questionId: "q1",
      questionVersion: version,
      reporter: { brand: "b", accountId, childId: null, role: "parent" },
      servedIn: "s",
      clientReportId: `c${n}`,
      reason: "wrong",
      reportedAt: T0,
    });
  it("holds when open reports on one version come from 3 different accounts (R17)", () => {
    expect(ProblemReport.thresholdReached([file(1, "a"), file(2, "a"), file(3, "b")], 1)).toBe(false);
    expect(ProblemReport.thresholdReached([file(1, "a"), file(2, "b"), file(3, "c", 2)], 1)).toBe(false);
    expect(ProblemReport.thresholdReached([file(1, "a"), file(2, "b"), file(3, "c")], 1)).toBe(true);
  });
});
