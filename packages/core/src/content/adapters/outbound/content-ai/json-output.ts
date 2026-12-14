/**
 * Model text → JSON value. Prompts ask for JSON only; this takes the first fenced code block, or
 * else the span from the first "{" to the last "}". Unparseable text becomes `{ __unparseable }`,
 * which then fails the task schema (a charged failure) with the text visible for diagnosis.
 */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  const candidate = fenced ?? text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  try {
    return JSON.parse(candidate);
  } catch {
    return { __unparseable: text.slice(0, 500) };
  }
}
