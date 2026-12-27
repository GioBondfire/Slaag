import type { SteadyClock } from "../../application/ports/operations.js";
import type { ProviderHealth } from "../../application/ports/email-sender.js";
import type { SendOutcome } from "../../domain/deliveries/send-outcome.js";

const FAILURES_TO_OPEN = 5;
const WITHIN_MS = 60_000;
const OPEN_FOR_MS = 60_000;

/** Stops a lane from claiming while its provider keeps failing, then lets one through to see (TECH-STACK › failure handling). */
export class CircuitBreaker {
  private failures: number[] = [];
  private openedAt: number | null = null;
  constructor(private readonly clock: SteadyClock) {}

  health(): ProviderHealth {
    if (this.openedAt === null) return "up";
    return this.clock.now() - this.openedAt >= OPEN_FOR_MS ? "halfOpen" : "down";
  }
  /** `refused` and `addressGone` are about one message: the provider itself works. */
  record(outcome: SendOutcome): SendOutcome {
    const now = this.clock.now();
    if (outcome.kind !== "tryAgain" && outcome.kind !== "unknown") {
      this.failures = [];
      this.openedAt = null;
      return outcome;
    }
    this.failures = [...this.failures.filter((at) => now - at < WITHIN_MS), now];
    if (this.openedAt !== null || this.failures.length >= FAILURES_TO_OPEN) this.openedAt = now;
    return outcome;
  }
}
