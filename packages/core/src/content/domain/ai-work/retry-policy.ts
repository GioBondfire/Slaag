import { ContentSettings } from "../content-settings.js";
import type { FailureKind } from "../sources/page-version.js";

export type RetryDecision = { retry: true; delayMs: number } | { retry: false; reason: "charged_bad_output" | "attempts_exhausted" | "disabled" };

/**
 * Which failures retry automatically (O4): steps with no AI cost (3 attempts: 1 min → 10 min → 1 h);
 * transient, usually uncharged AI failures (a small number, switchable); charged bad output never —
 * it waits for a manual retry. Content problems (blur, skew) are flagged, never retried.
 */
export const RetryPolicy = {
  decide(kind: FailureKind, attemptsSoFar: number, settings = ContentSettings.retries): RetryDecision {
    if (kind === "charged_ai") return { retry: false, reason: "charged_bad_output" };
    if (kind === "free") {
      const delay = settings.freeStepDelaysMs[attemptsSoFar - 1];
      return delay === undefined ? { retry: false, reason: "attempts_exhausted" } : { retry: true, delayMs: delay };
    }
    if (!settings.transientAiRetriesEnabled) return { retry: false, reason: "disabled" };
    return attemptsSoFar <= settings.transientAiRetries
      ? { retry: true, delayMs: settings.freeStepDelaysMs[Math.min(attemptsSoFar - 1, settings.freeStepDelaysMs.length - 1)] ?? 60_000 }
      : { retry: false, reason: "attempts_exhausted" };
  },
};
