import { extractJson } from "../json-output.js";

/**
 * Anthropic output → task-schema shape (anti-corruption): the JSON in the text content blocks.
 * Validation against the task schema happens in the routing adapter.
 */
export function translateAnthropicOutput(content: readonly { type: string; text?: string }[]): unknown {
  const text = content
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n");
  return extractJson(text);
}
