/**
 * Anthropic output → task-schema shape (anti-corruption). Prompts ask for JSON only; this takes
 * the first JSON object from the text content, tolerating a fenced code block. Validation against
 * the task schema happens in the routing adapter.
 */
export function translateAnthropicOutput(content: readonly { type: string; text?: string }[]): unknown {
  const text = content
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n");
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  const candidate = fenced ?? text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  try {
    return JSON.parse(candidate);
  } catch {
    return { __unparseable: text.slice(0, 500) };
  }
}
