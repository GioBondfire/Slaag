import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import type { MicroUsd } from "../../../../shared/kernel/money.js";
import type { FactSelection } from "../../../domain/questions/fact-selection.js";
import { type GenerationOptions, GenerationRun, type GenerationUnit, type Urgency } from "../../../domain/questions/generation-run.js";
import { type Ctx, commit, type Deps } from "../../deps.js";
import { queueAiTask, withAiDispatch } from "../../services/ai-dispatch.js";
import { selectUnits } from "../../services/generation-selection.js";

export interface GenerationRequest {
  actor: Actor;
  selection: FactSelection;
  options: GenerationOptions;
  urgency?: Urgency;
}

/** The generation dialog's preview: units, question count and estimated cost. Curator. */
export const previewGeneration =
  (deps: Deps) =>
  async (input: GenerationRequest): Promise<{ units: GenerationUnit[]; questions: number; estimatedCostMicroUsd: MicroUsd }> => {
    requireCurator(input.actor);
    const units = await deps.uow.run((ctx) => selectUnits(ctx, input.selection, input.options));
    const estimate = units.length === 0 ? 0 : await deps.ai.estimateCost("question_generation", units.length, input.urgency ?? "batch");
    return { units, questions: units.reduce((n, u) => n + u.count, 0), estimatedCostMicroUsd: estimate };
  };

async function queueUnit(ctx: Ctx, deps: Deps, run: GenerationRun, u: GenerationUnit, urgency: Urgency) {
  const r = ctx.repos.content;
  const facts = [];
  const avoid: string[] = [];
  for (const [i, factId] of u.factIds.entries()) {
    const fact = await r.facts.load(factId);
    const core = fact.core;
    const anchor = await r.anchors.load(u.anchorIds[i] ?? (u.anchorIds[0] as string));
    if (!core) continue;
    facts.push({
      factId,
      anchorId: anchor.id,
      statement: core.canonicalStatement,
      paraphrases: core.paraphrases,
      factType: core.factType,
      keyTerms: core.keyTerms,
      verbatim: u.basis === "verbatim" ? (anchor.liveContent?.verbatim ?? null) : null,
    });
    for (const q of await r.questions.listByFact(factId)) {
      const latest = q.item.versions.at(-1);
      if (latest) avoid.push(latest.content.body.prompt);
    }
  }
  const source = await r.sourceDocuments.load(u.sourceDocumentId);
  return queueAiTask(ctx, deps, {
    kind: "question_generation",
    subject: { generationRunId: run.id, unitKey: u.key },
    subjectKey: `${run.id}:${u.key}`,
    attempt: 1,
    input: { unitKey: u.key, language: source.language, facts, count: u.count, types: u.types, basis: u.basis, avoid },
    urgency,
  });
}

/**
 * Starts a generation run (AC-C12): only a curator; logs who, when, selection, mode and options;
 * queues one QuestionGeneration task per unit. Questions arrive as drafts for Gate 2. Curator.
 */
export const startGenerationRun =
  (deps: Deps) =>
  async (input: GenerationRequest & { mode?: "generate_more" | "regenerate" }): Promise<{ generationRunId: string; units: number }> => {
    requireCurator(input.actor);
    const urgency = input.urgency ?? "batch";
    return withAiDispatch(deps, async (ctx, queue) => {
      const units = await selectUnits(ctx, input.selection, input.options);
      const run = GenerationRun.start(
        deps.ids.next("run"),
        { startedBy: actorRef(input.actor), selection: input.selection, mode: input.mode ?? "generate_more", options: input.options, urgency, units },
        deps.clock.now(),
      );
      await commit(ctx, ctx.repos.content.generationRuns, run);
      for (const u of units) queue(await queueUnit(ctx, deps, run, u, urgency));
      return { generationRunId: run.id, units: units.length };
    });
  };
