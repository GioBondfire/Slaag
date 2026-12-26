import { systemSchema } from "@slaag/db";
import { and, eq, gt, isNull, lt, lte, or, sql } from "@slaag/db/orm";
import type { Db } from "../shared/adapters/drizzle/types.js";
import type { Clock } from "../shared/ports/clock.js";
import { inLockOrder, type LimitKey, LIMITS, type LimitSubject, type Reservation, type ReserveResult, type UsageLimits, type UsageRefunds, windowOf } from "./usage-limits.js";

const u = systemSchema.usageLimits;
const r = systemSchema.usageLimitRefunds;

/** `refund` on the caller's transaction. */
export class DrizzleUsageRefunds implements UsageRefunds {
  constructor(private readonly tx: Db) {}

  async refund(reservation: Reservation): Promise<void> {
    const first = await this.tx.insert(r).values({ attemptId: reservation.attemptId }).onConflictDoNothing().returning({ id: r.attemptId });
    if (first.length === 0) return;
    const { max } = LIMITS[reservation.limitKey];
    for (const s of inLockOrder(reservation.subjects)) {
      await this.tx
        .update(u)
        .set({ used: sql`greatest(${u.used} - 1, 0)`, blockedUntil: sql`case when ${u.used} - 1 < ${max} then null else ${u.blockedUntil} end` })
        .where(and(eq(u.subjectType, s.type), eq(u.subjectId, s.id), eq(u.limitKey, reservation.limitKey), eq(u.window, reservation.window)));
    }
  }
}

/** Usage limits in system.usage_limits. An advisory lock per subject makes the maximum a hard limit. */
export class DrizzleUsageLimits implements UsageLimits {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
  ) {}

  async reserve(subjects: readonly LimitSubject[], limitKey: LimitKey, attemptId: string): Promise<ReserveResult> {
    const now = this.clock.now();
    const { max, blockMs } = LIMITS[limitKey];
    const window = windowOf(limitKey, now);
    const ordered = inLockOrder(subjects);
    return this.db.transaction(async (tx) => {
      for (const s of ordered) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`usage:${limitKey}:${s.type}:${s.id}`}, 0))`);
      for (const s of ordered) {
        const mine = and(eq(u.subjectType, s.type), eq(u.subjectId, s.id), eq(u.limitKey, limitKey));
        const full = await tx.select({ used: u.used }).from(u).where(and(mine, or(gt(u.blockedUntil, now), and(eq(u.window, window), sql`${u.used} >= ${max}`)))).limit(1);
        if (full.length > 0) return { allowed: false };
      }
      const blockedUntil = new Date(now.getTime() + blockMs).toISOString();
      for (const s of ordered) {
        await tx
          .insert(u)
          .values({ subjectType: s.type, subjectId: s.id, limitKey, window, used: 1, limit: max, blockedUntil: max <= 1 ? new Date(blockedUntil) : null })
          .onConflictDoUpdate({
            target: [u.subjectType, u.subjectId, u.limitKey, u.window],
            set: { used: sql`${u.used} + 1`, blockedUntil: sql`case when ${u.used} + 1 >= ${max} then ${blockedUntil}::timestamptz else ${u.blockedUntil} end` },
          });
      }
      return { allowed: true, reservation: { attemptId, limitKey, window, subjects: ordered } };
    });
  }

  refund(reservation: Reservation): Promise<void> {
    return this.db.transaction((tx) => new DrizzleUsageRefunds(tx as unknown as Db).refund(reservation));
  }

  async purgeExpired(): Promise<number> {
    const now = this.clock.now();
    let n = 0;
    for (const [key, def] of Object.entries(LIMITS)) {
      // Windows are ISO timestamps of one length, so text order is time order.
      const over = new Date(now.getTime() - def.windowMs).toISOString();
      const gone = await this.db
        .delete(u)
        .where(and(eq(u.limitKey, key), lte(u.window, over), or(isNull(u.blockedUntil), lte(u.blockedUntil, now))))
        .returning({ id: u.subjectId });
      n += gone.length;
    }
    // A refund can only repeat while its attempt is being retried; a day is ample.
    await this.db.delete(r).where(lt(r.refundedAt, new Date(now.getTime() - 86_400_000)));
    return n;
  }
}
