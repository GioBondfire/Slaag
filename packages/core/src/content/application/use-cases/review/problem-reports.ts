import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant, NotAuthorised } from "../../../../shared/kernel/errors.js";
import { contentEvent } from "../../../domain/events.js";
import { ProblemReport } from "../../../domain/questions/problem-report.js";
import { commit, type Deps } from "../../deps.js";
import { recalculate } from "../../services/catalogue-recalculation.js";

/**
 * A parent or child reports a problem with a question (AC-C21). At the threshold of open reports
 * the question is held in the same transaction, so it leaves sessions at once. Customer.
 */
export const reportProblem =
  (deps: Deps) =>
  async (input: { actor: Actor; questionId: string; reason: string }): Promise<{ reportId: string; held: boolean }> => {
    if (input.actor.kind !== "customer") throw new NotAuthorised("error.auth.customer_only");
    const actor = input.actor;
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const q = await r.questions.load(input.questionId);
      const live = q.item.liveVersion;
      invariant(live, "error.problem_report.question_not_live");
      const report = ProblemReport.file(deps.ids.next("report"), {
        questionId: q.id,
        questionVersion: live.number,
        reporterRole: actor.role,
        reporterId: actor.userId,
        reason: input.reason,
        reportedAt: deps.clock.now(),
      });
      await commit(ctx, r.problemReports, report);
      const open = (await r.problemReports.listOpenByQuestion(q.id)).length;
      let held = false;
      if (ProblemReport.thresholdReached(open) && !q.item.holds.some((h) => h.reason === "problem_reports")) {
        q.hold("problem_reports", actorRef(actor), deps.clock.now(), `reports:${open}`);
        await commit(ctx, r.questions, q);
        await ctx.events.publish([contentEvent("ProblemReportThresholdReached", deps.clock.now(), { questionId: q.id, openReports: open })]);
        await recalculate(ctx, deps, "question", q.id);
        held = true;
      }
      return { reportId: report.id, held };
    });
  };

/**
 * A curator resolves a question's open reports: release the question, record that it was edited
 * (the edit went through review separately), or retire it. Curator.
 */
export const resolveProblemReports =
  (deps: Deps) =>
  async (input: { actor: Actor; questionId: string; outcome: "released" | "edited" | "retired"; reason?: string }): Promise<void> => {
    requireCurator(input.actor);
    const by = actorRef(input.actor);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const q = await r.questions.load(input.questionId);
      for (const report of await r.problemReports.listOpenByQuestion(q.id)) {
        report.resolve(input.outcome, by, deps.clock.now());
        await commit(ctx, r.problemReports, report);
      }
      if (input.outcome === "retired") q.retire(by, deps.clock.now(), input.reason ?? "problem_reports");
      else if (q.item.holds.some((h) => h.reason === "problem_reports")) q.release("problem_reports", by, deps.clock.now());
      await commit(ctx, r.questions, q);
      await recalculate(ctx, deps, "question", q.id);
    });
  };
