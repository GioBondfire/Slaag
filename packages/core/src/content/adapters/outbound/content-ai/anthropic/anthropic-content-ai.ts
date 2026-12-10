import { readFile } from "node:fs/promises";
import type { AiTaskKind } from "../../../../domain/ingestion/ai-routing-table.js";
import type { ProviderAdapter, ProviderJob, ProviderResult } from "../provider-adapter.js";

/** Prompt file for a task kind and prompt version, e.g. prompts/page-reading.v1.md. */
export function promptPath(kind: AiTaskKind, promptVersion: string): URL {
  return new URL(`./prompts/${kind.replaceAll("_", "-")}.${promptVersion}.md`, import.meta.url);
}

export async function loadPrompt(kind: AiTaskKind, promptVersion: string): Promise<string> {
  return readFile(promptPath(kind, promptVersion), "utf8");
}

/**
 * STUB. The Anthropic provider adapter: batch vs real time, prompt caching of the system prompt,
 * Anthropic payloads. Not implemented in this first pass (CONTENT-IMPLEMENTATION.md); submit
 * fails loudly so nothing silently pretends to call a model. The prompts and translate.ts are real.
 */
export class AnthropicContentAI implements ProviderAdapter {
  readonly provider = "anthropic";

  async submit(job: ProviderJob): Promise<void> {
    await loadPrompt(job.kind, job.route.promptVersion); // fails early on a missing prompt version
    throw new Error(`AnthropicContentAI is a stub: cannot submit ${job.kind} task ${job.taskId}`);
  }
  async collect(_limit: number): Promise<ProviderResult[]> {
    return [];
  }
  async acknowledge(_taskIds: readonly string[]): Promise<void> {}
}
