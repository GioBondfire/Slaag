import { invariant } from "../../../shared/kernel/errors.js";
import { FACT_TYPES, type FactType, type KeyTerm, type Paraphrase } from "./value-objects/index.js";

/** What a fact says: canonical statement, 1–2 paraphrases, type, key terms. Versioned and reviewed (Gate 1). */
export interface FactCore {
  canonicalStatement: string;
  paraphrases: Paraphrase[];
  factType: FactType;
  keyTerms: KeyTerm[];
}

export function assertFactCore(core: FactCore): void {
  invariant(core.canonicalStatement.trim().length > 0, "error.fact_core.statement_empty");
  invariant(core.paraphrases.length >= 1 && core.paraphrases.length <= 2, "error.fact_core.paraphrase_count", {
    count: core.paraphrases.length,
  });
  invariant(
    core.paraphrases.every((p) => p.trim().length > 0),
    "error.fact_core.paraphrase_empty",
  );
  invariant(FACT_TYPES.includes(core.factType), "error.fact_core.type", { factType: core.factType });
}
