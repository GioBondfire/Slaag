import type { AiProviderHold } from "../../../application/ports/content-ai.js";
import type { AiTaskKind } from "../../../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../../../domain/ai-work/provenance.js";

/** Token usage of one task, as the provider reports it (for cost). */
export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  /** What the provider billed, in USD, when it reports it (OpenRouter does). Wins over the price table. */
  reportedCostUsd?: number;
}

/** One task as handed to a provider: the route says which model and prompt version to use. */
export interface ProviderJob {
  taskId: string;
  kind: AiTaskKind;
  input: unknown;
  route: AiRoute;
  /** Batch API (cheaper, slower) or real time. Providers without a batch API run real time. */
  mode: "batch" | "real_time";
}

/** A provider's raw result: output already translated into the task kind's shape, not yet validated. */
export interface ProviderResult {
  taskId: string;
  kind: AiTaskKind;
  route: AiRoute;
  mode: "batch" | "real_time";
  outcome: { status: "done"; output: unknown; usage: Usage } | { status: "failed"; transient: boolean; message: string; usage: Usage | null };
}

/**
 * One provider (anthropic/, openai/, …): batch vs real time, prompts per task kind and the
 * translation of its payloads into task-schema shapes (anti-corruption). The routing adapter
 * validates, prices and hands results to Content.
 */
export interface ProviderAdapter {
  readonly provider: string;
  submit(job: ProviderJob): Promise<void>;
  /** Finished results in any order, repeated until acknowledged. */
  collect(limit: number): Promise<ProviderResult[]>;
  /** Unknown task IDs are ignored (acknowledge goes to every provider). */
  acknowledge(taskIds: readonly string[]): Promise<void>;
  /** The provider's hold, if it has stopped taking work (adapters that never hold omit this). */
  hold?(): Promise<AiProviderHold | null>;
  /** Lifts the hold. */
  resume?(): Promise<void>;
}
