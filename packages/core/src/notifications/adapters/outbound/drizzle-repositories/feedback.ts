import { notificationsSchema } from "@slaag/db";
import { and, asc, eq, inArray, isNull } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { FeedbackEntry, FeedbackInbox } from "../../../application/ports/repositories.js";
import { FEEDBACK_EFFECT, type FeedbackKind } from "../../../domain/email-addresses/feedback-rule.js";

const { emailFeedback: f } = notificationsSchema;
/** Kinds that prove the provider took the email. */
const ACCEPTED = (Object.keys(FEEDBACK_EFFECT) as FeedbackKind[]).filter((k) => FEEDBACK_EFFECT[k].accepted);

export const feedbackRepository = (tx: Db): FeedbackInbox => ({
  add: async (entry) => void (await tx.insert(f).values(entry).onConflictDoNothing({ target: f.reportId })),
  lockUnprocessed: async (limit) =>
    (await tx.select().from(f).where(isNull(f.processedAt)).orderBy(asc(f.receivedAt)).limit(limit).for("update", { skipLocked: true })).map(
      ({ receivedAt: _r, processedAt: _p, ...entry }) => entry as FeedbackEntry,
    ),
  markProcessed: async (reportId, at) => void (await tx.update(f).set({ processedAt: at }).where(eq(f.reportId, reportId))),
  async acceptanceOf(deliveryId) {
    const [row] = await tx.select({ at: f.occurredAt, attempt: f.attempt }).from(f).where(and(eq(f.deliveryId, deliveryId), inArray(f.kind, ACCEPTED))).orderBy(asc(f.occurredAt)).limit(1);
    return row ?? null;
  },
});
