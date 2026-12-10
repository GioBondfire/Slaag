import type { ActorRef } from "../../../shared/kernel/actor.js";
import type { Question } from "../../domain/questions/question.js";
import type { Ctx } from "../deps.js";
import { commit } from "../deps.js";

/**
 * After a question version is approved: open reports on older versions are closed as fixed (R17).
 * When no open report is left, the problem-report hold is released. The caller commits the question
 * and recalculates the catalogue.
 */
export async function closeReportsFixedByNewVersion(ctx: Ctx, q: Question, by: ActorRef, at: Date): Promise<void> {
  const live = q.item.liveVersion;
  if (!live) return;
  const r = ctx.repos.content;
  const open = await r.problemReports.listOpenByQuestion(q.id);
  let left = 0;
  for (const report of open) {
    if (report.questionVersion < live.number) {
      report.resolve("fixed", by, at);
      await commit(ctx, r.problemReports, report);
    } else left++;
  }
  if (left === 0 && q.item.holds.some((h) => h.reason === "problem_reports")) q.release("problem_reports", by, at);
}
