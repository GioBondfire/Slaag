import type { AiTaskKind } from "../../domain/ingestion/ai-routing-table.js";
import type { AiRoute } from "../../domain/ingestion/provenance.js";

/** Eval runs written by evals/content (content.eval_runs). SetAiRoute checks for a passing run. */
export interface EvalRunReads {
  /** The ID of a passing eval run for this task kind and route, or null. */
  passingRun(kind: AiTaskKind, route: AiRoute): Promise<string | null>;
}
