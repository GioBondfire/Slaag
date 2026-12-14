import { readFile } from "node:fs/promises";
import type { AiTaskKind } from "../../../domain/ai-work/ai-routing-table.js";

/**
 * Prompt file for a task kind and prompt version, e.g. prompts/page-reading.v1.md. Prompts are
 * provider-neutral (they ask for JSON matching the task schema), so every provider adapter shares them.
 */
export function promptPath(kind: AiTaskKind, promptVersion: string): URL {
  return new URL(`./prompts/${kind.replaceAll("_", "-")}.${promptVersion}.md`, import.meta.url);
}

export async function loadPrompt(kind: AiTaskKind, promptVersion: string): Promise<string> {
  return readFile(promptPath(kind, promptVersion), "utf8");
}
