import { notificationsSchema } from "@slaag/db";
import { and, desc, eq, inArray, isNotNull, lt, ne, notInArray, or, type SQL, sql } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { HistoryEntry, NotificationsRepositories, PageCursor, PlanningOmission, StaffAction } from "../../../application/ports/repositories.js";
import { toDeliveryState } from "./deliveries.js";
import { toNoticeState } from "./notices.js";

const { notices: n, deliveries: d, planningOmissions: o, staffActions: s, blockedAddresses, deletedAccounts, departures, emailFeedback, pushRegistrations } = notificationsSchema;

/** What spans tables: history, erasure and retention. */
export function recordRepositories(tx: Db): Pick<NotificationsRepositories, "staffActions" | "erase" | "records"> {
  /**
   * Deliveries before their notices: the sender locks a delivery first and may then add another to the
   * same notice, so the other order could deadlock with it.
   */
  const eraseNotices = async (which: SQL | undefined) => {
    const deliveryIds = tx.select({ id: d.id }).from(d).innerJoin(n, eq(n.id, d.noticeId)).where(which);
    await tx.delete(s).where(inArray(s.deliveryId, deliveryIds));
    await tx.delete(d).where(inArray(d.noticeId, tx.select({ id: n.id }).from(n).where(which)));
    await tx.delete(n).where(which);
  };

  const page = async (which: SQL | undefined, { before, limit }: { before: PageCursor | null; limit: number }): Promise<HistoryEntry[]> => {
    const after = before ? or(lt(n.createdAt, before.createdAt), and(eq(n.createdAt, before.createdAt), lt(n.id, before.id))) : undefined;
    const found = await tx.select().from(n).where(and(which, after)).orderBy(desc(n.createdAt), desc(n.id)).limit(limit);
    if (found.length === 0) return [];
    const ids = found.map((r) => r.id);
    const deliveries = await tx.select().from(d).where(inArray(d.noticeId, ids)).orderBy(d.createdAt, d.id);
    const omissions = await tx.select().from(o).where(inArray(o.noticeId, ids)).orderBy(o.id);
    const actions = deliveries.length === 0 ? [] : await tx.select().from(s).where(inArray(s.deliveryId, deliveries.map((x) => x.id))).orderBy(s.at);
    return found.map((row) => {
      const mine = deliveries.filter((x) => x.noticeId === row.id);
      return {
        notice: toNoticeState(row),
        deliveries: mine.map(toDeliveryState),
        omissions: omissions.filter((x) => x.noticeId === row.id).map(({ id: _, ...x }) => x as PlanningOmission),
        staffActions: actions.filter((x) => mine.some((y) => y.id === x.deliveryId)) as StaffAction[],
      };
    });
  };

  return {
    staffActions: { add: async (action) => void (await tx.insert(s).values(action)) },
    erase: {
      account: (accountId, brandId) => eraseNotices(and(eq(n.accountId, accountId), eq(n.brandId, brandId))),
      async user(userId) {
        await eraseNotices(eq(n.childId, userId));
        await tx.delete(s).where(or(eq(s.userId, userId), inArray(s.deliveryId, tx.select({ id: d.id }).from(d).where(and(eq(d.recipientKind, "user"), eq(d.recipientRef, userId))))));
        await tx.delete(d).where(and(eq(d.recipientKind, "user"), eq(d.recipientRef, userId)));
        await tx.delete(o).where(eq(o.userId, userId));
      },
    },
    records: {
      history: (accountId, options) => page(eq(n.accountId, accountId), options),
      withProblems: (types, options) =>
        page(
          and(
            inArray(n.alertType, [...types]),
            or(
              eq(n.dropReason, "stale"),
              isNotNull(n.deadline),
              sql`exists (select 1 from ${d} where ${d.noticeId} = ${n.id} and (${d.state} = 'failed' or ${d.notDeliveredAt} is not null or ${d.dropReason} in ('stale', 'blockedAddress', 'noAddress', 'switchedOff')))`,
              sql`exists (select 1 from ${o} where ${o.noticeId} = ${n.id} and ${o.reason} = 'nobody')`,
            ),
          ),
          options,
        ),
      async purge(cutoffs, billingTypes) {
        // By due time: a reminder can be recorded months before its prep session.
        const billing = inArray(n.alertType, [...billingTypes]);
        const old = or(and(notInArray(n.alertType, [...billingTypes]), lt(n.dueAt, cutoffs.records)), and(billing, lt(n.dueAt, cutoffs.billingRecords)));
        return {
          notices: (await tx.delete(n).where(and(ne(n.state, "waiting"), old)).returning({ id: n.id })).length,
          staffActions: (await tx.delete(s).where(lt(s.at, cutoffs.staffActions)).returning({ id: s.id })).length,
          feedbackReports: (await tx.delete(emailFeedback).where(and(lt(emailFeedback.receivedAt, cutoffs.feedbackReports), isNotNull(emailFeedback.processedAt))).returning({ id: emailFeedback.reportId })).length,
          deletedAccountMarkers: (await tx.delete(deletedAccounts).where(lt(deletedAccounts.deletedAt, cutoffs.deletedAccountMarkers)).returning({ id: deletedAccounts.accountId })).length,
          registrations: (await tx.delete(pushRegistrations).where(lt(pushRegistrations.refreshedAt, cutoffs.unusedRegistrations)).returning({ id: pushRegistrations.id })).length,
          blockedAddresses: (await tx.delete(blockedAddresses).where(lt(blockedAddresses.lastReportedAt, cutoffs.blockedAddresses)).returning({ id: blockedAddresses.addressHash })).length,
          departures: (await tx.delete(departures).where(lt(departures.departedAt, cutoffs.departures)).returning({ id: departures.userId })).length,
        };
      },
    },
  };
}
