import { notificationsSchema } from "@slaag/db";
import { and, asc, eq, lte } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { Notices, NotificationsRepositories } from "../../../application/ports/repositories.js";
import { Notice, type NoticeState, type NoticeSubject } from "../../../domain/notices/notice.js";
import { saved } from "./save-aggregate.js";

const { notices: n, planningOmissions } = notificationsSchema;
type Row = typeof n.$inferSelect;

/** Every subject ID has its own column; a field missing here doesn't compile. */
const SUBJECT_KEYS = Object.keys({
  childId: 0,
  sessionId: 0,
  sessionRevision: 0,
  assessmentId: 0,
  portionId: 0,
  heldDeliveryId: 0,
  invitationId: 0,
  billingNoticeId: 0,
  deletionId: 0,
  questionId: 0,
  sourceDocumentId: 0,
  limitSubjectType: 0,
  limitSubjectId: 0,
  limitKey: 0,
  budgetPercent: 0,
  digestWeekEndsAt: 0,
  amountCents: 0,
  effectiveOn: 0,
} satisfies Record<keyof NoticeSubject, 0>) as (keyof NoticeSubject)[];

export function toNoticeState(row: Row): NoticeState {
  const { id, alertType, sourceKey, brandId, accountId, language, occurredAt, dueAt, deadline, staleAt, state, dropReason, planAt, planAttempts, createdAt } = row;
  const subject = Object.fromEntries(SUBJECT_KEYS.flatMap((k) => (row[k] === null ? [] : [[k, row[k]]]))) as NoticeSubject;
  return { id, alertType, sourceKey, brandId, accountId, language, subject, occurredAt, dueAt, deadline, staleAt, state, dropReason, planAt, planAttempts, createdAt } as NoticeState;
}
const toNotice = (row: Row): Notice => Notice.restore(toNoticeState(row), row.revision);
const toRow = (notice: Notice): typeof n.$inferInsert => {
  const { subject, ...rest } = notice.snapshot();
  return { ...rest, ...subject, revision: notice.storedRevision + 1 };
};

export function noticeRepository(tx: Db): Notices {
  const first = (rows: Row[]) => (rows[0] ? toNotice(rows[0]) : undefined);
  return {
    async add(notice) {
      const rows = await tx.insert(n).values(toRow(notice)).onConflictDoNothing({ target: n.sourceKey }).returning({ id: n.id });
      if (rows.length > 0) notice.markSaved(1);
      return rows.length > 0;
    },
    find: async (id) => first(await tx.select().from(n).where(eq(n.id, id))),
    lock: async (id) => first(await tx.select().from(n).where(eq(n.id, id)).for("update")),
    save: (notice) =>
      saved("Notice", notice, tx.update(n).set(toRow(notice)).where(and(eq(n.id, notice.id), eq(n.revision, notice.storedRevision))).returning({ id: n.id })),
    idsToPlan: async (now, limit) =>
      (await tx.select({ id: n.id }).from(n).where(and(eq(n.state, "waiting"), lte(n.planAt, now))).orderBy(asc(n.planAt)).limit(limit)).map((r) => r.id),
    findByHeldDelivery: async (heldDeliveryId, alertType) => first(await tx.select().from(n).where(and(eq(n.heldDeliveryId, heldDeliveryId), eq(n.alertType, alertType))).limit(1)),
  };
}

export const omissionRepository = (tx: Db): NotificationsRepositories["omissions"] => ({
  add: async (omission) => void (await tx.insert(planningOmissions).values(omission)),
});
