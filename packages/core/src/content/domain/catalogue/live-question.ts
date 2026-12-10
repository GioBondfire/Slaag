import type { Difficulty, QuestionType } from "../questions/question-types.js";
import type { RubricV1 } from "../questions/rubric-v1.js";

/** The learner-visible body of a question. Which fields are used depends on the type. */
export interface QuestionBody {
  prompt: string;
  /** multiple_choice */
  options?: { id: string; text: string }[];
  /** matching: two columns */
  matchLeft?: { id: string; text: string }[];
  matchRight?: { id: string; text: string }[];
  /** ordering: the items, in the order shown (shuffled) */
  orderItems?: { id: string; text: string }[];
  /** true_false: the statement to judge */
  statement?: string;
}

export interface ModelAnswer {
  text: string;
  /** The facts the model answer is written from (AC-C15a). */
  citedFactIds: string[];
}

/** Published language: a live question as Prep sees it (ARCHITECTURE.md › the live catalogue). */
export interface LiveQuestion {
  questionId: string;
  version: number;
  type: QuestionType;
  body: QuestionBody;
  /** Learner-visible exhibit URL (open source or approved open alternative), if any. */
  exhibitUrl: string | null;
  modelAnswer: ModelAnswer;
  rubric: RubricV1;
  rubricVersion: number;
  factIds: string[];
  anchorIds: string[];
  difficulty: Difficulty;
}
