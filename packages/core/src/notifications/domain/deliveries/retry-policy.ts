import type { Channel } from "../contract/alert-types.js";
import { NotificationSettings as S } from "../notification-settings.js";

/** Between 80% and 120% of the delay, so failures don't come back all at once. `random` is in [0, 1). */
const jittered = (ms: number, random: number) => Math.round(ms * (0.8 + 0.4 * random));
const nth = (delays: readonly number[], n: number) => delays[Math.min(n, delays.length) - 1] ?? 0;

/** When to try again after attempt number `attempts`, or null to give up. */
export function nextAttemptAt(channel: Channel, input: { attempts: number; windowStart: Date; staleAt: Date; now: Date; random: number; retryAfterMs?: number | undefined }): Date | null {
  const { attempts, windowStart, staleAt, now, random, retryAfterMs = 0 } = input;
  if (channel === "push" && attempts >= S.pushAttempts) return null;
  const delay = Math.max(jittered(nth(channel === "push" ? S.pushRetryDelays : S.emailRetryDelays, attempts), random), retryAfterMs);
  const at = new Date(now.getTime() + delay);
  const windowEnd = windowStart.getTime() + (channel === "push" ? S.pushRetryWindow : S.emailRetryWindow);
  return at.getTime() < Math.min(windowEnd, staleAt.getTime()) ? at : null;
}

/** Another context couldn't answer. There is no last try here: the notice going stale ends it. */
export const nextReadAt = (failures: number, now: Date, random: number): Date => new Date(now.getTime() + jittered(nth(S.readRetryDelays, failures), random));
