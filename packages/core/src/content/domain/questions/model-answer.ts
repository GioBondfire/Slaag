import { invariant } from "../../../shared/kernel/errors.js";
import type { ModelAnswer } from "../../public/catalogue-contract/live-question.js";

export type { ModelAnswer };

/** A model answer is written only from its source facts and cites them (AC-C15a). */
export function assertModelAnswer(answer: ModelAnswer, factIds: readonly string[]): void {
  invariant(answer.text.trim().length > 0, "error.model_answer.empty");
  invariant(answer.citedFactIds.length > 0, "error.model_answer.no_citation");
  invariant(
    answer.citedFactIds.every((f) => factIds.includes(f)),
    "error.model_answer.cites_foreign_fact",
  );
}
