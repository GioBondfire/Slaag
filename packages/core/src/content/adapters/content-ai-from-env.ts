import type { Db } from "../../shared/adapters/drizzle/types.js";
import type { StaffAlert, StaffAlerts } from "../../shared/ports/staff-alerts.js";
import type { AiProviderHold } from "../application/ports/content-ai.js";
import { AI_TASK_KINDS, type AiTaskKind } from "../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../domain/ai-work/provenance.js";
import { AnthropicContentAI } from "./outbound/content-ai/anthropic/anthropic-content-ai.js";
import { DrizzleProviderResultStore } from "./outbound/content-ai/drizzle-provider-result-store.js";
import { OPENROUTER_PROVIDER, OpenRouterContentAI } from "./outbound/content-ai/openrouter/openrouter-content-ai.js";
import { DEFAULT_TYPICAL_USAGE, type PriceTable, Pricing } from "./outbound/content-ai/pricing.js";
import type { ProviderAdapter } from "./outbound/content-ai/provider-adapter.js";

/**
 * List prices for estimates, and for batch results that report no billed cost. USD per million
 * tokens, from OpenRouter's model list on 2026-12-14; cached input is not listed, so input price.
 * Batch runs at about half price (OpenRouter Batch API docs: "typically 50%").
 */
export const OPENROUTER_PRICES: PriceTable = {
  "openrouter/anthropic/claude-haiku-5.5": { inputPerMTok: 0.1, outputPerMTok: 0.5, cachedInputPerMTok: 0.1, batchDiscount: 0.5 },
  "openrouter/anthropic/claude-sonnet-5.5": { inputPerMTok: 2, outputPerMTok: 10, cachedInputPerMTok: 2, batchDiscount: 0.5 },
  "openrouter/anthropic/claude-opus-5.5": { inputPerMTok: 4, outputPerMTok: 20, cachedInputPerMTok: 4, batchDiscount: 0.5 },
};

const SONNET = "anthropic/claude-sonnet-5.5";
const OPUS = "anthropic/claude-opus-5.5";
const HAIKU = "anthropic/claude-haiku-5.5";

/**
 * The model per task kind on OpenRouter, used until the routing table names a route. From
 * TECH-STACK.md › AI and CONTENT-CONTEXT.md › ContentAI: Sonnet reads pages and reviews (a different
 * model from the producer), Opus extracts and generates, Haiku matches and checks duplicates.
 * Kinds the docs do not name are marked (judgement, 2026-12-14).
 */
export const DEFAULT_OPENROUTER_MODELS: Record<AiTaskKind, string> = {
  page_reading: SONNET,
  candidate_extraction: OPUS,
  question_generation: OPUS,
  regeneration: OPUS, // judgement: the content pipeline's model, curator-initiated
  index_proposal: OPUS, // judgement: once per book, maps the table of contents to standard nodes
  standard_extraction: OPUS, // judgement: once per standard, structure matters more than cost
  ai_review: SONNET,
  model_answer_check: SONNET, // judgement: a checking role like ai_review, not the producer's model
  match_judgement: HAIKU,
  duplicate_question_check: HAIKU,
  standard_node_match: HAIKU, // judgement: a matching task like match_judgement
};

/**
 * Content's AI providers, prices and fallback routes from the environment, for both apps'
 * composition roots:
 * - OPENROUTER_API_KEY: adds the OpenRouter adapter (results kept in PostgreSQL).
 * - Fallback routes (until the routing table has a route for a kind): DEFAULT_OPENROUTER_MODELS,
 *   or, when OPENROUTER_MODEL is set (e.g. anthropic/claude-haiku-5.5 for cheap testing), that one
 *   model for every kind.
 * - OPENROUTER_CONCURRENCY: real-time calls in flight per process (default 4).
 * - OPENROUTER_BATCH=off: run batch-urgency tasks real time instead of through the Batch API.
 * - OPENROUTER_BATCH_MIN_REQUESTS / OPENROUTER_BATCH_MAX_WAIT_MS: send a model's waiting batch jobs
 *   once this many wait (default 200) or the oldest has waited this long (default 2 minutes).
 * - BACKOFFICE_URL: put in the hold alert as the link to the pipeline page.
 * A provider going on hold (credit ran out, key refused) is announced once through `alerts`.
 * The Anthropic adapter stays registered (a stub) so stored routes naming it still resolve.
 */
export function contentAiFromEnv(env: NodeJS.ProcessEnv, db: Db, alerts?: StaffAlerts): { providers: ProviderAdapter[]; pricing: Pricing; fallbackRoutes: Partial<Record<AiTaskKind, AiRoute>> } {
  const providers: ProviderAdapter[] = [new AnthropicContentAI()];
  const fallbackRoutes: Partial<Record<AiTaskKind, AiRoute>> = {};
  const key = env.OPENROUTER_API_KEY;
  if (key) {
    const num = (v: string | undefined) => (v ? Number(v) : undefined);
    providers.push(
      new OpenRouterContentAI({
        apiKey: key,
        store: new DrizzleProviderResultStore(db),
        concurrency: num(env.OPENROUTER_CONCURRENCY),
        batch: { enabled: env.OPENROUTER_BATCH !== "off", minRequests: num(env.OPENROUTER_BATCH_MIN_REQUESTS), maxWaitMs: num(env.OPENROUTER_BATCH_MAX_WAIT_MS) },
        onHold: alerts ? (hold) => alerts.send(holdAlert(hold, env.BACKOFFICE_URL)) : undefined,
      }),
    );
    for (const kind of AI_TASK_KINDS) fallbackRoutes[kind] = { provider: OPENROUTER_PROVIDER, model: env.OPENROUTER_MODEL || DEFAULT_OPENROUTER_MODELS[kind], promptVersion: "v1" };
  } else if (env.OPENROUTER_MODEL) {
    throw new Error("OPENROUTER_MODEL is set but OPENROUTER_API_KEY is not");
  }
  return { providers, pricing: new Pricing({ ...OPENROUTER_PRICES }, DEFAULT_TYPICAL_USAGE), fallbackRoutes };
}

const REASON: Record<AiProviderHold["reason"], string> = {
  out_of_credit: "The AI credit has run out",
  key_refused: "The AI provider refused Slaag's API key",
};

/**
 * The staff email for a hold. English: it goes to the people running Slaag, not to learners or
 * parents, and the back office has no i18n yet.
 */
export function holdAlert(hold: AiProviderHold, backofficeUrl?: string): StaffAlert {
  const page = backofficeUrl ? `${backofficeUrl.replace(/\/$/, "")}/content/pipeline` : "the back office pipeline page (/content/pipeline)";
  return {
    subject: `Slaag: AI pipeline stopped (${hold.provider}: ${hold.reason.replaceAll("_", " ")})`,
    text: [
      `${REASON[hold.reason]}, so Slaag has stopped sending AI work to ${hold.provider}.`,
      "",
      `Since: ${hold.since.toISOString()}`,
      `Tasks waiting: ${hold.waitingTasks}`,
      `Provider said: ${hold.message}`,
      "",
      "Nothing has failed and nothing is lost: the work waits.",
      hold.reason === "out_of_credit" ? "Add credit with the provider, then press Resume on" : "Fix the key, then press Resume on",
      `${page} (system administrator).`,
      "",
      "This email is sent once per stop.",
    ].join("\n"),
  };
}
