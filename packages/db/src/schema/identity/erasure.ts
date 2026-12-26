import { text } from "drizzle-orm/pg-core";
import { identity, ts } from "./common.js";

/** Progress of one account deletion, so a retry skips finished steps. */
export const erasureRuns = identity.table("erasure_runs", {
  deletionId: text("deletion_id").primaryKey(),
  brandId: text("brand_id").notNull(),
  stepsDone: text("steps_done").array().notNull(),
  startedAt: ts("started_at").notNull(),
  finishedAt: ts("finished_at"),
});
