import type { Clock } from "../shared/ports/clock.js";
import { type LimitKey, LIMITS, type LimitSubject, type Reservation, type ReserveResult, type UsageLimits, windowIsOver, windowOf } from "./usage-limits.js";

interface Counter {
  limitKey: LimitKey;
  window: string;
  used: number;
  blockedUntil: Date | null;
}

/** The fake: same contract tests as the PostgreSQL one. */
export class InMemoryUsageLimits implements UsageLimits {
  private readonly counters = new Map<string, Counter>();
  private readonly refunded = new Set<string>();
  /** Set to make every call fail, as when the counters can't be reached. */
  unreachable = false;

  constructor(private readonly clock: Clock) {}

  async reserve(subjects: readonly LimitSubject[], limitKey: LimitKey, attemptId: string): Promise<ReserveResult> {
    this.check();
    const now = this.clock.now();
    const { max, blockMs } = LIMITS[limitKey];
    const window = windowOf(limitKey, now);
    const prefix = (s: LimitSubject) => `${s.type}|${s.id}|${limitKey}|`;
    for (const s of subjects) {
      for (const [k, c] of this.counters) if (k.startsWith(prefix(s)) && c.blockedUntil && c.blockedUntil > now) return { allowed: false };
      if ((this.counters.get(prefix(s) + window)?.used ?? 0) >= max) return { allowed: false };
    }
    for (const s of subjects) {
      const c = this.counters.get(prefix(s) + window) ?? { limitKey, window, used: 0, blockedUntil: null };
      c.used++;
      if (c.used >= max) c.blockedUntil = new Date(now.getTime() + blockMs);
      this.counters.set(prefix(s) + window, c);
    }
    return { allowed: true, reservation: { attemptId, limitKey, window, subjects } };
  }

  async refund(r: Reservation): Promise<void> {
    this.check();
    if (this.refunded.has(r.attemptId)) return;
    this.refunded.add(r.attemptId);
    for (const s of r.subjects) {
      const c = this.counters.get(`${s.type}|${s.id}|${r.limitKey}|${r.window}`);
      if (!c) continue;
      c.used = Math.max(0, c.used - 1);
      if (c.used < LIMITS[r.limitKey].max) c.blockedUntil = null;
    }
  }

  async purgeExpired(): Promise<number> {
    const now = this.clock.now();
    let n = 0;
    for (const [k, c] of this.counters) {
      if (!windowIsOver(c.limitKey, c.window, now) || (c.blockedUntil && c.blockedUntil > now)) continue;
      this.counters.delete(k);
      n++;
    }
    return n;
  }

  private check(): void {
    if (this.unreachable) throw new Error("usage limits unreachable");
  }
}
