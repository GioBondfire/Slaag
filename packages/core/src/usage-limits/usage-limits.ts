/**
 * Usage Limits (ARCHITECTURE.md › Usage limits): a generic module any context may use. It knows
 * subjects and limit keys, never what they mean. This first part covers failed attempts in
 * fixed-length windows with a block (IDENTITY-CONTEXT.md I14, I66).
 */

/** Who is counted. `id` must already be hashed when it is personal (an IP or email address). */
export interface LimitSubject {
  type: "ip" | "installation" | "email" | "user";
  id: string;
}

export interface LimitDefinition {
  /** Attempts allowed in one window. */
  max: number;
  windowMs: number;
  /** Taking the last slot blocks the subject this long, even when the window rolls over. */
  blockMs: number;
}

const MINUTE = 60_000;

/** Every limit, in one place. */
export const LIMITS = {
  /** Wrong link codes, per IP address and per installation (I14). */
  "linkCode.failedRedemption": { max: 10, windowMs: 15 * MINUTE, blockMs: 60 * MINUTE },
  /** Wrong passwords, per email address (AC-A1a). The sign-in provider counts per IP address itself. */
  "signIn.failedPassword": { max: 10, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE },
  /** Verification and reset emails asked for, per email address (AC-A1a). */
  "signIn.emailRequest": { max: 5, windowMs: 60 * MINUTE, blockMs: 60 * MINUTE },
  /** Challenges asked for, per IP address: keeps the table small. A shared school network fits easily. */
  "deviceSignIn.challenge": { max: 600, windowMs: 15 * MINUTE, blockMs: 5 * MINUTE },
} as const satisfies Record<string, LimitDefinition>;

export type LimitKey = keyof typeof LIMITS;

/** A slot taken for every subject at once. Hand it to `refund` if the attempt turned out fine. */
export interface Reservation {
  attemptId: string;
  limitKey: LimitKey;
  /** Start of the window it was counted in. */
  window: string;
  subjects: readonly LimitSubject[];
}

export type ReserveResult = { allowed: true; reservation: Reservation } | { allowed: false };

/** Gives reserved slots back. Applies once per attempt ID; bound to the caller's transaction. */
export interface UsageRefunds {
  refund(reservation: Reservation): Promise<void>;
}

export interface UsageLimits extends UsageRefunds {
  /**
   * Takes one slot for every subject, or none if any subject is full or blocked. Commits in its own
   * short transaction, so whatever happens to the caller's work afterwards the attempt stays counted.
   */
  reserve(subjects: readonly LimitSubject[], limitKey: LimitKey, attemptId: string): Promise<ReserveResult>;
  /** Deletes counters whose window and block are over (and with them the hashed addresses). */
  purgeExpired(): Promise<number>;
}

export const windowOf = (limitKey: LimitKey, now: Date): string => {
  const { windowMs } = LIMITS[limitKey];
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs).toISOString();
};

export const windowIsOver = (limitKey: LimitKey, window: string, now: Date): boolean => new Date(window).getTime() + LIMITS[limitKey].windowMs <= now.getTime();

/** One fixed order, so two callers with the same subjects can never wait for each other. */
export const inLockOrder = (subjects: readonly LimitSubject[]): LimitSubject[] =>
  [...subjects].sort((a, b) => (`${a.type}:${a.id}` < `${b.type}:${b.id}` ? -1 : 1));
