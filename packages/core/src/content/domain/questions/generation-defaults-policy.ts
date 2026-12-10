import type { ImportanceTier } from "../facts/importance.js";
import type { FactType } from "../facts/value-objects/index.js";
import type { QuestionType } from "../../public/catalogue-contract/question-types.js";

/**
 * Defaults for the generation dialog (AC-C13): questions per fact by effective tier
 * (~4 / 2 / 0–1) and question types by fact type. Peripheral defaults to 0 (the curator can
 * override to 1); diagram labelling is deferred (D3), so diagram labels get no default type.
 */
export const GenerationDefaultsPolicy = {
  countsByTier: { core: 4, supporting: 2, peripheral: 0 } as Record<ImportanceTier, number>,

  typesByFactType: {
    definition: ["define_term", "matching", "fill_in_blank"],
    fact: ["multiple_choice", "true_false_with_correction", "fill_in_blank"],
    date_or_event: ["multiple_choice", "true_false_with_correction", "fill_in_blank"],
    process_step: ["ordering", "missing_step"],
    list_item: ["ordering", "missing_step"],
    cause_and_effect: ["why"],
    diagram_label: [],
  } as Record<FactType, QuestionType[]>,

  defaultsFor(tier: ImportanceTier, factType: FactType): { count: number; types: QuestionType[] } {
    return { count: this.countsByTier[tier], types: this.typesByFactType[factType] };
  },
};

/** Fact-group types: one "part of" group (ordering, missing step) or several linked facts (paragraph). */
export const GROUP_TYPES: readonly QuestionType[] = ["ordering", "missing_step", "paragraph"];
