import type { z } from "zod";
import type { TaskOutput } from "../../../../application/ports/content-ai.js";
import type { AiTaskKind } from "../../../../domain/ingestion/ai-routing-table.js";
import { AiReviewOutput } from "./ai-review.schema.js";
import { CandidateExtractionOutput } from "./candidate-extraction.schema.js";
import { DuplicateQuestionCheckOutput } from "./duplicate-question-check.schema.js";
import { IndexProposalOutput } from "./index-proposal.schema.js";
import { MatchJudgementOutput } from "./match-judgement.schema.js";
import { ModelAnswerCheckOutput } from "./model-answer-check.schema.js";
import { PageReadingOutput } from "./page-reading.schema.js";
import { QuestionGenerationOutput } from "./question-generation.schema.js";
import { RegenerationOutput } from "./regeneration.schema.js";
import { StandardExtractionOutput } from "./standard-extraction.schema.js";
import { StandardNodeMatchOutput } from "./standard-node-match.schema.js";

/**
 * ONE output schema per task kind, shared by every provider adapter. A provider's translated
 * output must parse here before it reaches Content; a parse failure is a charged AI failure.
 */
export const TASK_SCHEMAS: { [K in AiTaskKind]: z.ZodType<TaskOutput<K>> } = {
  index_proposal: IndexProposalOutput,
  page_reading: PageReadingOutput,
  candidate_extraction: CandidateExtractionOutput,
  match_judgement: MatchJudgementOutput,
  question_generation: QuestionGenerationOutput,
  model_answer_check: ModelAnswerCheckOutput,
  duplicate_question_check: DuplicateQuestionCheckOutput,
  standard_extraction: StandardExtractionOutput,
  standard_node_match: StandardNodeMatchOutput,
  ai_review: AiReviewOutput,
  regeneration: RegenerationOutput,
};

export type ValidationResult<K extends AiTaskKind> = { ok: true; output: TaskOutput<K> } | { ok: false; issues: string[] };

export function validateTaskOutput<K extends AiTaskKind>(kind: K, raw: unknown): ValidationResult<K> {
  const parsed = (TASK_SCHEMAS[kind] as z.ZodType<TaskOutput<K>>).safeParse(raw);
  return parsed.success ? { ok: true, output: parsed.data } : { ok: false, issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
}
