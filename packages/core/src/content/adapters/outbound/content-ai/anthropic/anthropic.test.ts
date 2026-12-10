import { describe, expect, it } from "vitest";
import { AI_TASK_KINDS } from "../../../../domain/ingestion/ai-routing-table.js";
import { loadPrompt } from "./anthropic-content-ai.js";
import { translateAnthropicOutput } from "./translate.js";

describe("Anthropic adapter pieces", () => {
  it("has a v1 prompt for every task kind", async () => {
    for (const kind of AI_TASK_KINDS) expect((await loadPrompt(kind, "v1")).length).toBeGreaterThan(50);
  });
  it("extracts JSON from plain or fenced text", () => {
    expect(translateAnthropicOutput([{ type: "text", text: 'Here: {"a":1}' }])).toEqual({ a: 1 });
    expect(translateAnthropicOutput([{ type: "text", text: '```json\n{"b":[2]}\n```' }])).toEqual({ b: [2] });
    expect(translateAnthropicOutput([{ type: "text", text: "no json" }])).toHaveProperty("__unparseable");
  });
});
