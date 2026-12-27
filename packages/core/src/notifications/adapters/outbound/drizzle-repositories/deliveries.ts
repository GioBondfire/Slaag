import { notificationsSchema } from "@slaag/db";
import { and, asc, eq, inArray, isNull, lte, min } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { Deliveries } from "../../../application/ports/repositories.js";
import type { Lane } from "../../../domain/contract/alert-types.js";
import { Delivery, type DeliveryState } from "../../../domain/deliveries/delivery.js";
import { saved } from "./save-aggregate.js";

const { deliveries: d } = notificationsSchema;
type Row = typeof d.$inferSelect;

export const toDeliveryState = ({ revision: _, ...row }: Row): DeliveryState => row as DeliveryState;
const toDelivery = (row: Row): Delivery => Delivery.restore(toDeliveryState(row), row.revision);
const toRow = (delivery: Delivery): typeof d.$inferInsert => ({ ...delivery.snapshot(), revision: delivery.storedRevision + 1 });

export function deliveryRepository(tx: Db): Deliveries {
  const first = (rows: Row[]) => (rows[0] ? toDelivery(rows[0]) : undefined);
  return {
    async add(delivery) {
      const rows = await tx.insert(d).values(toRow(delivery)).onConflictDoNothing().returning({ id: d.id });
      if (rows.length > 0) delivery.markSaved(1);
      return rows.length > 0;
    },
    find: async (id) => first(await tx.select().from(d).where(eq(d.id, id))),
    lock: async (id) => first(await tx.select().from(d).where(eq(d.id, id)).for("update")),
    save: (delivery) =>
      saved("Delivery", delivery, tx.update(d).set(toRow(delivery)).where(and(eq(d.id, delivery.id), eq(d.revision, delivery.storedRevision))).returning({ id: d.id })),
    ofNotice: async (noticeId) => (await tx.select().from(d).where(eq(d.noticeId, noticeId)).orderBy(d.createdAt, d.id)).map(toDelivery),
    // Skipping locked rows is what lets several workers share a lane.
    lockDue: async (lane, now, limit) =>
      (
        await tx
          .select()
          .from(d)
          .where(and(eq(d.state, "pending"), eq(d.lane, lane), lte(d.nextAttemptAt, now)))
          .orderBy(asc(d.rank), asc(d.nextAttemptAt))
          .limit(limit)
          .for("update", { skipLocked: true })
      ).map(toDelivery),
    lockEndedLeases: async (now, limit) =>
      (
        await tx
          .select()
          .from(d)
          .where(and(inArray(d.state, ["preparing", "dispatching"]), lte(d.leaseUntil, now)))
          .orderBy(asc(d.leaseUntil))
          .limit(limit)
          .for("update", { skipLocked: true })
      ).map(toDelivery),
    lockWaitedOut: async (now, limit) =>
      (
        await tx
          .select()
          .from(d)
          .where(and(eq(d.state, "unconfirmed"), lte(d.nextAttemptAt, now)))
          .orderBy(asc(d.nextAttemptAt))
          .limit(limit)
          .for("update", { skipLocked: true })
      ).map(toDelivery),
    withUnfinishedAddress: async (types, limit) =>
      (
        await tx
          .select({ id: d.id })
          .from(d)
          .where(and(inArray(d.alertType, [...types]), inArray(d.state, ["sent", "failed", "dropped"]), isNull(d.addressFinishedAt)))
          .orderBy(asc(d.createdAt))
          .limit(limit)
      ).map((r) => r.id),
    async oldestDue(now) {
      const rows = await tx
        .select({ lane: d.lane, at: min(d.nextAttemptAt) })
        .from(d)
        .where(and(eq(d.state, "pending"), lte(d.nextAttemptAt, now)))
        .groupBy(d.lane);
      return Object.fromEntries(rows.flatMap((r) => (r.at ? [[r.lane, r.at]] : []))) as Partial<Record<Lane, Date>>;
    },
  };
}
