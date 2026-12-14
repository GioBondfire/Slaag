import type { Db } from "../../shared/adapters/drizzle/types.js";
import { AI_TASK_KINDS, type AiTaskKind } from "../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../domain/ai-work/provenance.js";
import { AnthropicContentAI } from "./outbound/content-ai/anthropic/anthropic-content-ai.js";
import { DrizzleProviderResultStore } from "./outbound/content-ai/drizzle-provider-result-store.js";
import { OPENROUTER_PROVIDER, OpenRouterContentAI } from "./outbound/content-ai/openrouter/openrouter-content-ai.js";
import { DEFAULT_TYPICAL_USAGE, type PriceTable, Pricing } from "./outbound/content-ai/pricing.js";
import type { ProviderAdapter } from "./outbound/content-ai/provider-adapter.js";

/**
 * List prices for estimates (actual OpenRouter costs come from what it bills). USD per million
 * tokens, from OpenRouter's model list on 2026-12-14; cached input is not listed, so input price.
 */
export const OPENROUTER_PRICES: PriceTable = {
  "openrouter/anthropic/claude-haiku-5.5": { inputPerMTok: 0.1, outputPerMTok: 0.5, cachedInputPerMTok: 0.1, batchDiscount: 1 },
  "openrouter/anthropic/claude-sonnet-5.5": { inputPerMTok: 2, outputPerMTok: 10, cachedInputPerMTok: 2, batchDiscount: 1 },
  "openrouter/anthropic/claude-opus-5.5": { inputPerMTok: 4, outputPerMTok: 20, cachedInputPerMTok: 4, batchDiscount: 1 },
};

/**
 * Content's AI providers, prices and fallback routes from the environment, for both apps'
 * composition roots:
 * - OPENROUTER_API_KEY: adds the OpenRouter adapter (results kept in PostgreSQL).
 * - OPENROUTER_MODEL (e.g. anthropic/claude-haiku-5.5): routes every task kind to that model until
 *   the routing table has a route for it.
 * - OPENROUTER_CONCURRENCY: calls in flight per process (default 4).
 * The Anthropic adapter stays registered (a stub) so stored routes naming it still resolve.
 */
export function contentAiFromEnv(env: NodeJS.ProcessEnv, db: Db): { providers: ProviderAdapter[]; pricing: Pricing; fallbackRoutes: Partial<Record<AiTaskKind, AiRoute>> } {
  const providers: ProviderAdapter[] = [new AnthropicContentAI()];
  const fallbackRoutes: Partial<Record<AiTaskKind, AiRoute>> = {};
  const key = env.OPENROUTER_API_KEY;
  if (key) {
    providers.push(new OpenRouterContentAI({ apiKey: key, store: new DrizzleProviderResultStore(db), concurrency: env.OPENROUTER_CONCURRENCY ? Number(env.OPENROUTER_CONCURRENCY) : undefined }));
    const model = env.OPENROUTER_MODEL;
    if (model) for (const kind of AI_TASK_KINDS) fallbackRoutes[kind] = { provider: OPENROUTER_PROVIDER, model, promptVersion: "v1" };
  } else if (env.OPENROUTER_MODEL) {
    throw new Error("OPENROUTER_MODEL is set but OPENROUTER_API_KEY is not");
  }
  return { providers, pricing: new Pricing({ ...OPENROUTER_PRICES }, DEFAULT_TYPICAL_USAGE), fallbackRoutes };
}
