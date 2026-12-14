import type { MicroUsd } from "../../../../shared/kernel/money.js";
import type { AiTaskKind } from "../../../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../../../domain/ai-work/provenance.js";
import type { Usage } from "./provider-adapter.js";

/** Price per million tokens in USD, per model; batch runs at `batchDiscount` of the price. */
export interface ModelPrice {
  inputPerMTok: number;
  outputPerMTok: number;
  cachedInputPerMTok: number;
  batchDiscount: number;
}

export type PriceTable = Record<string, ModelPrice>;

/**
 * Prices are configuration, not code: the composition root passes the table (CONTENT-IMPLEMENTATION.md
 * lists the values to fill in). A model missing from the table costs 0 and is reported by `unpriced`,
 * unless the provider reported what it billed (`Usage.reportedCostUsd`). Estimates always use the table.
 */
export class Pricing {
  constructor(
    private readonly prices: PriceTable,
    /** Typical tokens per task kind, for estimates shown before a manual retry or a generation run. */
    private readonly typicalUsage: Partial<Record<AiTaskKind, Usage>> = {},
  ) {}

  priceOf(route: AiRoute): ModelPrice | undefined {
    return this.prices[`${route.provider}/${route.model}`];
  }

  unpriced(route: AiRoute): boolean {
    return this.priceOf(route) === undefined;
  }

  cost(route: AiRoute, usage: Usage, mode: "batch" | "real_time"): MicroUsd {
    // A billed figure from the provider is the truth; the table is only for providers that report none.
    if (usage.reportedCostUsd !== undefined) return Math.round(usage.reportedCostUsd * 1_000_000);
    const p = this.priceOf(route);
    if (!p) return 0;
    const usd =
      (usage.inputTokens * p.inputPerMTok + usage.outputTokens * p.outputPerMTok + usage.cachedInputTokens * p.cachedInputPerMTok) / 1_000_000;
    const factor = mode === "batch" ? p.batchDiscount : 1;
    return Math.round(usd * factor * 1_000_000);
  }

  estimate(kind: AiTaskKind, route: AiRoute, count: number, mode: "batch" | "real_time"): MicroUsd {
    const usage = this.typicalUsage[kind] ?? DEFAULT_TYPICAL_USAGE[kind];
    return this.cost(route, usage, mode) * count;
  }
}

/** Rough per-task token counts (to be calibrated from real runs). */
export const DEFAULT_TYPICAL_USAGE: Record<AiTaskKind, Usage> = {
  index_proposal: { inputTokens: 6_000, outputTokens: 3_000, cachedInputTokens: 0 },
  page_reading: { inputTokens: 3_000, outputTokens: 2_000, cachedInputTokens: 1_500 },
  candidate_extraction: { inputTokens: 6_000, outputTokens: 2_500, cachedInputTokens: 2_000 },
  match_judgement: { inputTokens: 4_000, outputTokens: 800, cachedInputTokens: 1_000 },
  question_generation: { inputTokens: 2_500, outputTokens: 3_000, cachedInputTokens: 1_500 },
  model_answer_check: { inputTokens: 1_500, outputTokens: 300, cachedInputTokens: 800 },
  duplicate_question_check: { inputTokens: 2_000, outputTokens: 200, cachedInputTokens: 800 },
  standard_extraction: { inputTokens: 20_000, outputTokens: 8_000, cachedInputTokens: 0 },
  standard_node_match: { inputTokens: 5_000, outputTokens: 1_000, cachedInputTokens: 0 },
  ai_review: { inputTokens: 3_000, outputTokens: 300, cachedInputTokens: 1_500 },
  regeneration: { inputTokens: 2_000, outputTokens: 1_500, cachedInputTokens: 0 },
};
