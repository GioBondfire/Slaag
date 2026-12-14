import { describe, expect, it } from "vitest";
import { SequenceRandom } from "../../../../../shared/adapters/fakes/fakes.js";
import type { AiRoute } from "../../../../domain/ai-work/provenance.js";
import { contentAiContract } from "../content-ai.contract.js";
import { Pricing } from "../pricing.js";
import type { ProviderJob } from "../provider-adapter.js";
import { InMemoryProviderResultStore, LOST_IN_FLIGHT } from "../provider-result-store.js";
import { RoutingContentAI } from "../routing-content-ai.js";
import { OpenRouterContentAI, type OpenRouterOptions } from "./openrouter-content-ai.js";

const route: AiRoute = { provider: "openrouter", model: "anthropic/claude-haiku-5.5", promptVersion: "v1" };
const usage = { prompt_tokens: 1200, completion_tokens: 300, cost: 0.00027, prompt_tokens_details: { cached_tokens: 200 } };

type Call = { url: string; body: { model: string; messages: { role: string; content: unknown }[] }; auth: string | null };

/** A fetch that answers from `reply` and records what was sent. */
function fakeFetch(reply: (body: Call["body"]) => { status?: number; json: unknown } | Error) {
  const calls: Call[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Call["body"];
    calls.push({ url: String(url), body, auth: new Headers(init?.headers).get("authorization") });
    const r = reply(body);
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200 });
  }) as typeof fetch;
  return { fn, calls };
}

const completion = (content: string) => ({ json: { choices: [{ finish_reason: "stop", message: { content } }], usage } });

function adapter(reply: Parameters<typeof fakeFetch>[0], extra: Partial<OpenRouterOptions> = {}) {
  const f = fakeFetch(reply);
  const store = new InMemoryProviderResultStore();
  const ai = new OpenRouterContentAI({ apiKey: "test-key", store, fetch: f.fn, waitForResult: true, ...extra });
  return { ai, store, calls: f.calls };
}

const job = (over: Partial<ProviderJob> = {}): ProviderJob => ({
  taskId: "t1",
  kind: "model_answer_check",
  input: { items: [] },
  route,
  mode: "batch",
  ...over,
});

describe("OpenRouterContentAI", () => {
  it("sends the prompt and input to chat completions and returns parsed JSON with billed usage", async () => {
    const { ai, calls } = adapter(() => completion('```json\n{"results":[]}\n```'));
    await ai.submit(job());
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(calls[0]?.auth).toBe("Bearer test-key");
    expect(calls[0]?.body.model).toBe("anthropic/claude-haiku-5.5");
    expect(String(calls[0]?.body.messages[0]?.content)).toContain("Model answer check");
    expect(String(calls[0]?.body.messages[1]?.content)).toContain('{"items":[]}');
    const [r] = await ai.collect(10);
    expect(r).toMatchObject({
      taskId: "t1",
      mode: "real_time",
      outcome: { status: "done", output: { results: [] }, usage: { inputTokens: 1000, cachedInputTokens: 200, outputTokens: 300, reportedCostUsd: 0.00027 } },
    });
  });

  it("calls the provider once per task ID until acknowledged", async () => {
    const { ai, calls } = adapter(() => completion('{"results":[]}'));
    await ai.submit(job());
    await ai.submit(job());
    expect(calls).toHaveLength(1);
    await ai.acknowledge(["t1"]);
    expect(await ai.collect(10)).toEqual([]);
  });

  it("treats rate limits and network errors as transient, bad requests as not", async () => {
    const limited = adapter(() => ({ status: 429, json: { error: { code: 429, message: "slow down" } } }));
    await limited.ai.submit(job());
    expect((await limited.ai.collect(1))[0]?.outcome).toMatchObject({ status: "failed", transient: true, message: "openrouter 429: slow down" });

    const offline = adapter(() => new Error("ECONNRESET"));
    await offline.ai.submit(job());
    expect((await offline.ai.collect(1))[0]?.outcome).toMatchObject({ status: "failed", transient: true });

    const bad = adapter(() => ({ status: 400, json: { error: { code: 400, message: "no such model" } } }));
    await bad.ai.submit(job());
    expect((await bad.ai.collect(1))[0]?.outcome).toMatchObject({ status: "failed", transient: false });
  });

  it("refuses tasks it cannot send without calling the provider", async () => {
    const { ai, calls } = adapter(() => completion("{}"));
    await ai.submit(job({ taskId: "p1", kind: "page_reading", input: { pageVersionId: "pv", file: { sourceFileId: "f", checksum: null }, fileIndex: 0, spreadHalf: null, imageRef: "img/1", language: "af" } }));
    await ai.submit(job({ taskId: "i1", kind: "index_proposal", input: {} }));
    expect(calls).toHaveLength(0);
    const out = await ai.collect(10);
    expect(out.map((r) => r.outcome)).toEqual([
      expect.objectContaining({ status: "failed", transient: false, message: expect.stringContaining("no image URL resolver") }),
      expect.objectContaining({ status: "failed", transient: false, message: expect.stringContaining("source file") }),
    ]);
  });

  it("sends the page image when a resolver is configured", async () => {
    const { ai, calls } = adapter(() => completion("{}"), { imageUrl: async (ref) => `https://media.test/${ref}` });
    await ai.submit(job({ kind: "page_reading", input: { pageVersionId: "pv", file: { sourceFileId: "f", checksum: null }, fileIndex: 0, spreadHalf: null, imageRef: "img/1", language: "af" } }));
    expect(calls[0]?.body.messages[1]?.content).toEqual([expect.objectContaining({ type: "text" }), { type: "image_url", image_url: { url: "https://media.test/img/1" } }]);
  });

  it("fails calls lost in flight transiently", async () => {
    let now = new Date("2026-12-14T00:00:00Z");
    const store = new InMemoryProviderResultStore();
    await store.claim("openrouter", job(), now);
    const ai = new OpenRouterContentAI({ apiKey: "k", store, fetch: fakeFetch(() => completion("{}")).fn, now: () => now, lostAfterMs: 60_000 });
    expect(await ai.collect(10)).toEqual([]);
    now = new Date(now.getTime() + 61_000);
    expect((await ai.collect(10))[0]?.outcome).toEqual({ status: "failed", transient: true, message: LOST_IN_FLIGHT, usage: null });
  });

  it("runs calls in the background by default", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const f = fakeFetch(() => completion('{"results":[]}'));
    const slow = (async (...a: Parameters<typeof fetch>) => {
      await gate;
      return f.fn(...a);
    }) as typeof fetch;
    const ai = new OpenRouterContentAI({ apiKey: "k", store: new InMemoryProviderResultStore(), fetch: slow });
    await ai.submit(job());
    expect(await ai.collect(10)).toEqual([]);
    release();
    await ai.drain();
    expect((await ai.collect(10))[0]?.outcome.status).toBe("done");
  });
});

contentAiContract("RoutingContentAI over OpenRouter (fake HTTP)", () => {
  const { ai } = adapter((body) => {
    const system = String(body.messages[0]?.content);
    return completion(system.includes("AI review") ? '{"verdict":"confident","reasons":[]}' : '{"results":"not an array"}');
  });
  return new RoutingContentAI({ routeFor: async () => route, shadowFor: async () => undefined }, [ai], new Pricing({}), new SequenceRandom([0.5]));
});
