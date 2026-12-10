import type { Importance, ImportanceTier } from "../facts/importance.js";
import type { ImportanceSignal } from "../facts/value-objects/index.js";

const RULES: Record<ImportanceSignal, { allowed: ImportanceTier[]; default: Importance }> = {
  margin_keyword: { allowed: ["core"], default: { tier: "core", weight: 90 } },
  bold_term: { allowed: ["core", "supporting"], default: { tier: "core", weight: 70 } },
  heading: { allowed: ["core", "supporting"], default: { tier: "supporting", weight: 70 } },
  summary_box: { allowed: ["core", "supporting"], default: { tier: "core", weight: 65 } },
  end_of_chapter_question: { allowed: ["core", "supporting"], default: { tier: "core", weight: 60 } },
  body_text: { allowed: ["supporting"], default: { tier: "supporting", weight: 50 } },
  enrichment: { allowed: ["peripheral"], default: { tier: "peripheral", weight: 40 } },
};

/**
 * Textbook signal → proposed tier and weight (AC-C26). The AI's own suggestion is kept when its
 * tier is one the signal allows; otherwise the signal's default is used. Margin keywords are
 * always Core with the highest weight.
 */
export const ImportanceProposalPolicy = {
  propose(signal: ImportanceSignal, aiSuggestion?: { tier: ImportanceTier; weight: number }): Importance {
    const rule = RULES[signal];
    if (aiSuggestion && rule.allowed.includes(aiSuggestion.tier)) {
      const weight = Math.min(100, Math.max(0, Math.round(aiSuggestion.weight)));
      return { tier: aiSuggestion.tier, weight: signal === "margin_keyword" ? Math.max(weight, rule.default.weight) : weight, signal };
    }
    return { ...rule.default, signal };
  },
};
