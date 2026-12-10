import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import { DomainError } from "../../../../shared/kernel/errors.js";
import type { MicroUsd } from "../../../../shared/kernel/money.js";
import { routeKey } from "../../../domain/ingestion/provenance.js";
import type { AiTask } from "../../../domain/ingestion/ai-task.js";
import type { SourceCounts } from "../../../domain/questions/generation-run.js";
import { MechanicalRubric } from "../../../domain/questions/mechanical-rubric.js";
import { assertQuestionContent, Question, type QuestionContent } from "../../../domain/questions/question.js";
import { isMechanical } from "../../../public/catalogue-contract/question-types.js";
import { RUBRIC_FORMAT_VERSION } from "../../../public/catalogue-contract/rubric-v1.js";
import { type Ctx, commit, type Deps } from "../../deps.js";
import type { TaskOutput } from "../../ports/content-ai.js";
import { queueAiTask, SYSTEM_REF, withAiDispatch } from "../../services/ai-dispatch.js";
import { submitForReview } from "../../services/review-submission.js";

/** What travels between the three generation steps (generation → model-answer check → duplicate check). */
interface UnitContext {
  generationRunId: string;
  unitKey: string;
  drafts: { key: string; content: QuestionContent }[];
  counts: Partial<SourceCounts>;
  cost: MicroUsd;
  route: string | null;
}

type Generated = TaskOutput<"question_generation">["questions"][number];

/** Builds question content from generator output; mechanical rubrics are derived by code (never by the AI). */
export function toQuestionContent(g: Generated, unit: { factIds: string[]; anchorIds: string[]; basis: "paraphrase" | "verbatim" }): QuestionContent {
  const factIds = g.factIds.filter((f) => unit.factIds.includes(f));
  const rubric =
    isMechanical(g.type) || g.type === "true_false_with_correction"
      ? MechanicalRubric.derive(g.type, g.body, g.answerKey ?? (undefined as never), g.writtenRubric ?? undefined)
      : { formatVersion: RUBRIC_FORMAT_VERSION, questionType: g.type, rule: { kind: "written" as const, written: g.writtenRubric ?? (undefined as never) } };
  const content: QuestionContent = {
    type: g.type,
    difficulty: g.difficulty,
    factIds: factIds.length > 0 ? factIds : unit.factIds,
    anchorIds: unit.anchorIds,
    basis: unit.basis,
    body: g.body,
    modelAnswer: { text: g.modelAnswer.text, citedFactIds: g.modelAnswer.citedFactIds.filter((f) => unit.factIds.includes(f)) },
    rubric,
    exhibitId: null,
  };
  assertQuestionContent(content);
  return content;
}

async function finishUnit(ctx: Ctx, deps: Deps, c: UnitContext, queue: (t: AiTask) => void): Promise<void> {
  const r = ctx.repos.content;
  const run = await r.generationRuns.load(c.generationRunId);
  if (run.isRecorded(c.unitKey)) return;
  const unit = run.unit(c.unitKey);
  const source = await r.sourceDocuments.load(unit.sourceDocumentId);
  let created = 0;
  for (const d of c.drafts) {
    const q = Question.draft(deps.ids.next("q"), unit.sourceDocumentId, run.id, d.content, SYSTEM_REF, deps.clock.now());
    const facts = [];
    for (const f of d.content.factIds) {
      const core = (await r.facts.find(f))?.core;
      if (core) facts.push({ factId: f, statement: core.canonicalStatement });
    }
    await submitForReview(
      ctx,
      deps,
      q,
      1,
      { itemKind: "question", sourceDocumentId: unit.sourceDocumentId, subject: source.subject, questionType: d.content.type },
      SYSTEM_REF,
      { reviewKind: "question", pageImageRef: null, facts },
      queue,
    );
    await commit(ctx, r.questions, q);
    created++;
  }
  run.recordUnit(c.unitKey, { ...c.counts, created }, c.cost, c.route);
  if (run.allUnitsRecorded) run.complete(deps.clock.now());
  await commit(ctx, r.generationRuns, run);
}

function add(counts: Partial<SourceCounts>, key: keyof SourceCounts, n: number): void {
  counts[key] = (counts[key] ?? 0) + n;
}

/**
 * Applies the three generation steps' results for one unit (AC-C15a/b). QuestionGeneration: builds
 * drafts (invalid ones dropped) and queues the model-answer check. ModelAnswerCheck: drops drafts
 * whose model answer goes beyond the facts, queues the duplicate check. DuplicateQuestionCheck:
 * drops near-duplicates of existing questions, creates the rest as drafts submitted for Gate 2,
 * records the unit and completes the run when every unit is in. A failed step records the unit
 * with what survived so far (nothing created). Job (AI result).
 */
export const recordGeneratedQuestions =
  (deps: Deps) =>
  async (input: { actor: Actor; aiTaskId: string }): Promise<"next_step_queued" | "unit_recorded" | "ignored"> => {
    requireSystemOrCurator(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const task = await r.aiTasks.load(input.aiTaskId);
      if (task.status !== "done" && task.status !== "failed") return "ignored";
      const run = await r.generationRuns.load(task.subject.generationRunId as string);
      const unitKey = task.subject.unitKey as string;
      if (run.isRecorded(unitKey) || run.status !== "running") {
        task.markIgnored();
        await commit(ctx, r.aiTasks, task);
        return "ignored";
      }
      const unit = run.unit(unitKey);
      const prev = (task.context as UnitContext | null) ?? { generationRunId: run.id, unitKey, drafts: [], counts: {}, cost: 0, route: null };
      const c: UnitContext = { ...prev, counts: { ...prev.counts }, cost: prev.cost + task.costMicroUsd, route: task.route ? routeKey(task.route) : prev.route };
      const failed = task.status === "failed" || task.output === null;
      task.markRecorded();
      await commit(ctx, r.aiTasks, task);

      if (failed) {
        add(c.counts, "droppedInvalid", c.drafts.length);
        await finishUnit(ctx, deps, { ...c, drafts: [] }, queue);
        return "unit_recorded";
      }

      if (task.kind === "question_generation") {
        const out = task.output as TaskOutput<"question_generation">;
        out.questions.forEach((g, i) => {
          if (!unit.types.includes(g.type)) {
            add(c.counts, "droppedInvalid", 1); // a type the run did not ask for
            return;
          }
          try {
            c.drafts.push({ key: `q${i}`, content: toQuestionContent(g, unit) });
          } catch (e) {
            if (!(e instanceof DomainError)) throw e;
            add(c.counts, "droppedInvalid", 1);
          }
        });
        if (c.drafts.length === 0) {
          await finishUnit(ctx, deps, c, queue);
          return "unit_recorded";
        }
        const facts: { factId: string; statement: string }[] = [];
        for (const f of unit.factIds) {
          const core = (await r.facts.find(f))?.core;
          if (core) facts.push({ factId: f, statement: core.canonicalStatement });
        }
        queue(
          await queueAiTask(ctx, deps, {
            kind: "model_answer_check",
            subject: task.subject,
            subjectKey: `${run.id}:${unitKey}`,
            attempt: 1,
            input: { items: c.drafts.map((d) => ({ key: d.key, modelAnswer: d.content.modelAnswer.text, facts })) },
            context: c,
            urgency: task.urgency,
          }),
        );
        return "next_step_queued";
      }

      if (task.kind === "model_answer_check") {
        const out = task.output as TaskOutput<"model_answer_check">;
        const bad = new Set(out.results.filter((x) => !x.onlyFromFacts).map((x) => x.key));
        add(c.counts, "droppedModelAnswer", c.drafts.filter((d) => bad.has(d.key)).length);
        c.drafts = c.drafts.filter((d) => !bad.has(d.key));
        const existing = [];
        for (const f of unit.factIds) {
          for (const q of await r.questions.listByFact(f)) {
            const v = q.item.liveVersion ?? q.item.openDraft;
            if (v && !q.item.isRetired) existing.push({ questionId: q.id, prompt: v.content.body.prompt });
          }
        }
        if (c.drafts.length === 0 || existing.length === 0) {
          await finishUnit(ctx, deps, c, queue);
          return "unit_recorded";
        }
        queue(
          await queueAiTask(ctx, deps, {
            kind: "duplicate_question_check",
            subject: task.subject,
            subjectKey: `${run.id}:${unitKey}`,
            attempt: 1,
            input: { factId: unit.factIds[0] as string, newQuestions: c.drafts.map((d) => ({ key: d.key, prompt: d.content.body.prompt })), existing },
            context: c,
            urgency: task.urgency,
          }),
        );
        return "next_step_queued";
      }

      const out = task.output as TaskOutput<"duplicate_question_check">;
      const dup = new Set(out.duplicates.map((d) => d.key));
      add(c.counts, "droppedDuplicate", c.drafts.filter((d) => dup.has(d.key)).length);
      c.drafts = c.drafts.filter((d) => !dup.has(d.key));
      await finishUnit(ctx, deps, c, queue);
      return "unit_recorded";
    });
  };

