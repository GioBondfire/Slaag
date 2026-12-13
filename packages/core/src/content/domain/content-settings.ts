import type { ItemKind } from "./review/versioned-item.js";

/**
 * Content settings with decided defaults in one place (Design Conventions). A future settings
 * table (Platform Config / `settings` rows) may override them; until then these are the values.
 */
export const ContentSettings = {
  retries: {
    /** Steps with no AI cost: 3 attempts, 1 min → 10 min → 1 h (O4). */
    freeStepDelaysMs: [60_000, 600_000, 3_600_000],
    /** AI steps, transient failures (network, rate limit, overload, expired batch): automatic retries. */
    transientAiRetries: 2,
    transientAiRetriesEnabled: true,
    /** A source's pipeline pauses after this many failures in a row. */
    pauseAfterConsecutiveFailures: 5,
  },
  review: {
    /** Gate 2 sampling under curator review (AC-C18). */
    batchSampleRate: 0.1,
    batchMinimumSample: 5,
    batchPassRate: 0.95,
    /** Spot-check rate of auto-approved items per item kind; written questions 20% (AC-C34). */
    spotCheckRate: {
      fact_core: 0.1,
      anchor: 0.05,
      link_set: 0.05,
      question: 0.1,
      exhibit_alternative: 0.1,
    } as Record<ItemKind, number>,
    spotCheckRateWrittenQuestions: 0.2,
    /** Auto-approval pauses above this error rate, counted over the last `errorRateWindow` checks, with at least `pauseMinimumChecks` (AC-C34, R13). */
    pauseErrorRate: 0.05,
    errorRateWindow: 50,
    pauseMinimumChecks: 20,
    problemReportHoldThreshold: 3,
  },
  reconciliation: {
    /** When a standard node's shortlist is larger than this, it is trimmed by key-term text search. */
    shortlistLimit: 40,
  },
} as const;
