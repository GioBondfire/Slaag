import { describe, expect, it } from "vitest";
import type { Db } from "../../shared/adapters/drizzle/types.js";
import { AI_TASK_KINDS } from "../domain/ai-work/ai-routing-table.js";
import { contentAiFromEnv, DEFAULT_OPENROUTER_MODELS, OPENROUTER_PRICES } from "./content-ai-from-env.js";

const db = {} as Db; // never queried while building

describe("contentAiFromEnv", () => {
  it("without a key, registers only the Anthropic stub and no routes", () => {
    const ai = contentAiFromEnv({}, db);
    expect(ai.providers.map((p) => p.provider)).toEqual(["anthropic"]);
    expect(ai.fallbackRoutes).toEqual({});
  });

  it("with a key, routes each task kind to its documented model", () => {
    const ai = contentAiFromEnv({ OPENROUTER_API_KEY: "k" }, db);
    expect(ai.providers.map((p) => p.provider)).toEqual(["anthropic", "openrouter"]);
    expect(ai.fallbackRoutes.page_reading).toEqual({ provider: "openrouter", model: "anthropic/claude-sonnet-5.5", promptVersion: "v1" });
    expect(ai.fallbackRoutes.candidate_extraction?.model).toBe("anthropic/claude-opus-5.5");
    expect(ai.fallbackRoutes.match_judgement?.model).toBe("anthropic/claude-haiku-5.5");
  });

  it("OPENROUTER_MODEL overrides every kind (cheap testing)", () => {
    const ai = contentAiFromEnv({ OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "anthropic/claude-haiku-5.5" }, db);
    for (const kind of AI_TASK_KINDS) expect(ai.fallbackRoutes[kind]?.model).toBe("anthropic/claude-haiku-5.5");
  });

  it("has a list price for every default model", () => {
    for (const model of Object.values(DEFAULT_OPENROUTER_MODELS)) expect(OPENROUTER_PRICES[`openrouter/${model}`]).toBeDefined();
  });
});
