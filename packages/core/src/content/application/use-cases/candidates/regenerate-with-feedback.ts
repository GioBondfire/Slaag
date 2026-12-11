import { type Actor, actorRef, requireCurator, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import type { QuestionContent } from "../../../domain/questions/question.js";
import { commit, type Deps } from "../../deps.js";
import type { TaskOutput } from "../../ports/content-ai.js";
import { queueAiTask, SYSTEM_REF, withAiDispatch } from "../../services/ai-dispatch.js";
import { submitForReview } from "../../services/review-submission.js";
import { sourceOf } from "../../services/versioned-items.js";
import { toQuestionContent } from "../generation/record-generated-questions.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";

type Target = "candidate" | "fact" | "question";

/**
 * "Herskep met terugvoer" (AC-C37): the curator names what is wrong and which parts to redo; a
 * Regeneration task is queued with the current content and the feedback. Curator.
 */
export const regenerateWithFeedback =
  (deps: Deps) =>
  async (input: { actor: Actor; target: Target; id: string; feedback: string; parts: string[] }): Promise<{ aiTaskId: string }> => {
    requireCurator(input.actor);
    invariant(input.feedback.trim().length > 0, "error.regeneration.feedback_empty");
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      let current: unknown;
      let language: string;
      let factIds: string[] = [];
      if (input.target === "candidate") {
        const c = await r.factCandidates.load(input.id);
        invariant(!c.isResolved, "error.candidate.already_resolved");
        current = { core: c.core, anchor: c.anchor };
        language = c.language;
      } else if (input.target === "fact") {
        const f = await r.facts.load(input.id);
        current = f.item.openDraft?.content ?? f.core;
        language = f.language;
      } else {
        const q = await r.questions.load(input.id);
        current = q.currentContent;
        factIds = q.currentContent.factIds;
        language = (await r.sourceDocuments.load(q.sourceDocumentId)).language;
      }
      const facts = [];
      for (const f of factIds) {
        const core = (await r.facts.find(f))?.core;
        if (core) facts.push({ factId: f, statement: core.canonicalStatement });
      }
      const attempt = (await inSequence([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], (n) => r.aiTasks.find(`regeneration:${input.target}:${input.id}:${n}`))).filter(Boolean).length + 1;
      const task = await queueAiTask(ctx, deps, {
        kind: "regeneration",
        subject: { target: input.target, id: input.id },
        subjectKey: `${input.target}:${input.id}`,
        attempt,
        input: { target: input.target, parts: input.parts, feedback: input.feedback, current, facts, language },
        context: { feedback: input.feedback, by: actorRef(input.actor) },
        urgency: "real_time",
      });
      queue(task);
      return { aiTaskId: task.id };
    });
  };

/**
 * Applies a regeneration: a candidate is edited in place (earlier content and the feedback kept in
 * its history); a fact or question gets a new version carrying the feedback, submitted for review.
 * Job (AI result).
 */
export const recordRegeneration =
  (deps: Deps) =>
  async (input: { actor: Actor; aiTaskId: string }): Promise<"applied" | "ignored"> => {
    requireSystemOrCurator(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const task = await r.aiTasks.load(input.aiTaskId);
      if (task.status !== "done") {
        if (task.status === "failed") {
          task.markRecorded();
          await commit(ctx, r.aiTasks, task);
        }
        return "ignored";
      }
      const out = task.output as TaskOutput<"regeneration">;
      const { feedback } = task.context as { feedback: string };
      const id = task.subject.id as string;
      const now = deps.clock.now();
      task.markRecorded();
      await commit(ctx, r.aiTasks, task);
      switch (task.subject.target as Target) {
        case "candidate": {
          const c = await r.factCandidates.load(id);
          if (c.isResolved || !out.core) return "ignored";
          c.edit({ core: { ...c.core, canonicalStatement: out.core.statement, paraphrases: out.core.paraphrases, keyTerms: out.core.keyTerms } }, SYSTEM_REF, now, feedback);
          await commit(ctx, r.factCandidates, c);
          return "applied";
        }
        case "fact": {
          const f = await r.facts.load(id);
          const base = f.item.openDraft?.content ?? f.core;
          if (!out.core || !base) return "ignored";
          const n = f.propose({ ...base, canonicalStatement: out.core.statement, paraphrases: out.core.paraphrases, keyTerms: out.core.keyTerms }, SYSTEM_REF, now, { feedback });
          await submitForReview(ctx, deps, f, n, { itemKind: "fact_core", sourceDocumentId: await sourceOf(ctx, "fact_core", f), subject: f.subject }, SYSTEM_REF, { reviewKind: "fact_core", pageImageRef: null, facts: [] }, queue);
          await commit(ctx, r.facts, f);
          return "applied";
        }
        case "question": {
          const q = await r.questions.load(id);
          if (!out.question) return "ignored";
          const c = q.currentContent;
          const content: QuestionContent = toQuestionContent(
            { type: c.type, difficulty: c.difficulty, factIds: c.factIds, body: out.question.body, answerKey: out.question.answerKey, writtenRubric: out.question.writtenRubric, modelAnswer: out.question.modelAnswer },
            { factIds: c.factIds, anchorIds: c.anchorIds, basis: c.basis },
          );
          const n = q.propose({ ...content, exhibitId: c.exhibitId }, SYSTEM_REF, now, { feedback });
          const source = await r.sourceDocuments.load(q.sourceDocumentId);
          await submitForReview(
            ctx,
            deps,
            q,
            n,
            { itemKind: "question", sourceDocumentId: q.sourceDocumentId, subject: source.subject, questionType: c.type },
            SYSTEM_REF,
            { reviewKind: "question", pageImageRef: null, facts: [] },
            queue,
            { outsideGenerationRun: true },
          );
          await commit(ctx, r.questions, q);
          return "applied";
        }
      }
    });
  };
