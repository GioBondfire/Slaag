import { type Actor, actorRef, requireCurator, requireParentOf } from "../../../../shared/kernel/actor.js";
import { invariant, NotAuthorised, NotFound } from "../../../../shared/kernel/errors.js";
import { contentEvent } from "../../../domain/events.js";
import { ProblemReport } from "../../../domain/questions/problem-report.js";
import { commit, type Deps } from "../../deps.js";
import { recalculate } from "../../services/catalogue-recalculation.js";

/**
 * A parent or child reports a problem with a question version they were served (AC-C21, R15, R17).
 * A retried report (same client report ID) and a second open report from the same account on the
 * same version are ignored. Open reports from 3 different accounts hold the question in the same
 * transaction, so it leaves sessions at once. Every report saves the question, which serialises
 * concurrent reports on it (no-race row 23). Brand and account come from the actor, never from the
 * caller, so a parent or child reports only within their own account (I23); a parent names the child
 * the question was served to, or null. Parent or child.
 */
export const reportProblem =
  (deps: Deps) =>
  async (input: {
    actor: Actor;
    childId: string | null;
    servedIn: string;
    questionId: string;
    version: number;
    clientReportId: string;
    reason: string;
  }): Promise<{ reportId: string; held: boolean; duplicate: boolean }> => {
    const actor = input.actor;
    if (actor.kind !== "parent" && actor.kind !== "child") throw new NotAuthorised("error.auth.customer_only");
    if (actor.kind === "parent" && input.childId !== null) requireParentOf(actor, input.childId);
    if (actor.kind === "child" && input.childId !== null && input.childId !== actor.userId) throw new NotAuthorised("error.auth.child_only");
    const reporter = { brand: actor.brandId, accountId: actor.accountId, childId: actor.kind === "child" ? actor.userId : input.childId, role: actor.kind };
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const retried = await r.problemReports.findByClientReportId(reporter.accountId, input.clientReportId);
      if (retried) return { reportId: retried.id, held: false, duplicate: true };
      const q = await r.questions.find(input.questionId);
      if (!q || !(await deps.reads.brandContent.isLicensed(reporter.brand, q.sourceDocumentId))) throw new NotFound("Question", input.questionId);
      const served = q.item.versions.find((v) => v.number === input.version);
      invariant(served && (served.state === "approved" || served.state === "superseded"), "error.problem_report.version_not_served", { version: input.version });
      const open = await r.problemReports.listOpenByQuestion(q.id);
      const same = open.find((p) => p.questionVersion === input.version && p.accountId === reporter.accountId);
      if (same) return { reportId: same.id, held: false, duplicate: true };
      const now = deps.clock.now();
      const report = ProblemReport.file(deps.ids.next("report"), {
        questionId: q.id,
        questionVersion: input.version,
        reporter,
        servedIn: input.servedIn,
        clientReportId: input.clientReportId,
        reason: input.reason,
        reportedAt: now,
      });
      await commit(ctx, r.problemReports, report);
      const all = [...open, report];
      let held = false;
      if (ProblemReport.thresholdReached(all, input.version) && !q.item.holds.some((h) => h.reason === "problem_reports")) {
        q.hold("problem_reports", actorRef(actor), now, `reports:${all.filter((p) => p.questionVersion === input.version).length}`);
        await ctx.events.publish([contentEvent("ProblemReportThresholdReached", now, { questionId: q.id, openReports: all.length })]);
        held = true;
      }
      await commit(ctx, r.questions, q);
      if (held) await recalculate(ctx, deps, "question", q.id);
      return { reportId: report.id, held, duplicate: false };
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
