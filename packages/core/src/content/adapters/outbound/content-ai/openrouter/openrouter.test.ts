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

type Sent = { method: string; path: string; body: any; auth: string | null };
type Reply = { status?: number; json: unknown } | Error;

/** A fake OpenRouter: answers each request from `reply` and records what was sent. */
function fakeOpenRouter(reply: (req: Sent) => Reply) {
  const sent: Sent[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url).replace("https://openrouter.ai/api/v1", "");
    const req: Sent = { method: init?.method ?? "GET", path, body: init?.body ? JSON.parse(String(init.body)) : undefined, auth: new Headers(init?.headers).get("authorization") };
    sent.push(req);
    const r = reply(req);
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200 });
  }) as typeof fetch;
  return { fn, sent };
}

const completion = (content: string) => ({ choices: [{ finish_reason: "stop", message: { content } }], usage });

function adapter(reply: (req: Sent) => Reply, extra: Partial<OpenRouterOptions> = {}) {
  const f = fakeOpenRouter(reply);
  const store = new InMemoryProviderResultStore();
  const logs: string[] = [];
  let now = new Date("2026-12-14T10:00:00Z");
  const ai = new OpenRouterContentAI({ apiKey: "test-key", store, fetch: f.fn, waitForResult: true, log: (m) => logs.push(m), now: () => now, ...extra });
  return { ai, store, sent: f.sent, logs, advance: (ms: number) => void (now = new Date(now.getTime() + ms)) };
}

const job = (over: Partial<ProviderJob> = {}): ProviderJob => ({ taskId: "t1", kind: "model_answer_check", input: { items: [] }, route, mode: "real_time", ...over });
const pageReading = (imageRef: string | null) => ({ pageVersionId: "pv", file: { sourceFileId: "f", checksum: null }, fileIndex: 0, spreadHalf: null, imageRef, language: "af" });

describe("OpenRouterContentAI, real time", () => {
  it("sends the prompt and input to chat completions and returns parsed JSON with billed usage", async () => {
    const { ai, sent } = adapter(() => ({ json: completion('```json\n{"results":[]}\n```') }));
    await ai.submit(job());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: "POST", path: "/chat/completions", auth: "Bearer test-key", body: { model: "anthropic/claude-haiku-5.5" } });
    expect(String(sent[0]?.body.messages[0].content)).toContain("Model answer check");
    expect(String(sent[0]?.body.messages[1].content)).toContain('{"items":[]}');
    const [r] = await ai.collect(10);
    expect(r).toMatchObject({
      taskId: "t1",
      mode: "real_time",
      outcome: { status: "done", output: { results: [] }, usage: { inputTokens: 1000, cachedInputTokens: 200, outputTokens: 300, reportedCostUsd: 0.00027 } },
    });
  });

  it("calls the provider once per task ID until acknowledged", async () => {
    const { ai, sent } = adapter(() => ({ json: completion('{"results":[]}') }));
    await ai.submit(job());
    await ai.submit(job());
    expect(sent).toHaveLength(1);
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
    const { ai, sent } = adapter(() => ({ json: completion("{}") }));
    await ai.submit(job({ taskId: "p1", kind: "page_reading", input: pageReading("img/1") }));
    await ai.submit(job({ taskId: "i1", kind: "index_proposal", input: {}, mode: "batch" }));
    expect(sent).toHaveLength(0);
    expect((await ai.collect(10)).map((r) => r.outcome)).toEqual([
      expect.objectContaining({ status: "failed", transient: false, message: expect.stringContaining("no image URL resolver") }),
      expect.objectContaining({ status: "failed", transient: false, message: expect.stringContaining("source file") }),
    ]);
  });

  it("sends the page image when a resolver is configured", async () => {
    const { ai, sent } = adapter(() => ({ json: completion("{}") }), { imageUrl: async (ref) => `https://media.test/${ref}` });
    await ai.submit(job({ kind: "page_reading", input: pageReading("img/1") }));
    expect(sent[0]?.body.messages[1].content).toEqual([expect.objectContaining({ type: "text" }), { type: "image_url", image_url: { url: "https://media.test/img/1" } }]);
  });

  it("fails real-time calls lost in flight transiently", async () => {
    const { ai, store, advance } = adapter(() => ({ json: completion("{}") }), { lostAfterMs: 60_000 });
    await store.claim("openrouter", job(), null, new Date("2026-12-14T10:00:00Z"));
    expect(await ai.collect(10)).toEqual([]);
    advance(61_000);
    expect((await ai.collect(10))[0]?.outcome).toEqual({ status: "failed", transient: true, message: LOST_IN_FLIGHT, usage: null });
  });

  it("runs calls in the background by default", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const f = fakeOpenRouter(() => ({ json: completion('{"results":[]}') }));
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

/** A fake batch server: accepts batches, then reports `rows` for them once `ready`. */
function batchServer() {
  const s = {
    ready: false,
    submitStatus: 202,
    status: "completed",
    rows: [] as unknown[],
    pages: 1,
    reply: (req: Sent): Reply => {
      if (req.method === "POST" && req.path === "/batches") return s.submitStatus === 202 ? { status: 202, json: { id: "batch-1", status: "validating" } } : { status: s.submitStatus, json: { error: { message: "nope" } } };
      if (req.path === "/chat/completions") return { json: completion('{"results":[]}') };
      if (req.path.startsWith("/batches/batch-1/results")) {
        if (!s.ready) return { status: 409, json: { error: { message: "running" } } };
        const second = req.path.includes("cursor=c2");
        const half = Math.ceil(s.rows.length / 2);
        if (s.pages === 2) return { json: second ? { data: s.rows.slice(half), has_more: false, next_cursor: null } : { data: s.rows.slice(0, half), has_more: true, next_cursor: "c2" } };
        return { json: { data: s.rows, has_more: false, next_cursor: null } };
      }
      if (req.path === "/batches/batch-1") return { json: { id: "batch-1", status: s.status, error: s.status === "failed" ? { message: "bad request in batch" } : null } };
      return { status: 404, json: {} };
    },
  };
  return s;
}
const okRow = (id: string) => ({ custom_id: id, response: { status_code: 200, body: { ...completion('{"results":[]}'), usage: { prompt_tokens: 100, completion_tokens: 10 } } }, error: null });

describe("OpenRouterContentAI, batch", () => {
  const opts = { batch: { minRequests: 3, maxWaitMs: 120_000, pollEveryMs: 60_000 } };

  it("holds batch jobs until enough wait, sends one batch per model, and stores results", async () => {
    const server = batchServer();
    const { ai, sent, advance } = adapter(server.reply, opts);
    await ai.submit(job({ taskId: "a", mode: "batch" }));
    await ai.submit(job({ taskId: "b", mode: "batch" }));
    expect(await ai.collect(10)).toEqual([]);
    expect(sent).toHaveLength(0); // two waiting, three needed
    await ai.submit(job({ taskId: "c", mode: "batch" }));
    await ai.collect(10);
    const submit = sent.find((r) => r.path === "/batches");
    expect(Object.keys(submit?.body)).toEqual(["endpoint", "model", "requests"]); // requests last
    expect(submit?.body).toMatchObject({ endpoint: "/v1/chat/completions", model: "anthropic/claude-haiku-5.5" });
    expect(submit?.body.requests.map((r: { custom_id: string }) => r.custom_id)).toEqual(["a", "b", "c"]);
    expect(submit?.body.requests[0].body.messages[0].role).toBe("system");

    // Polled at most once a minute; nothing until the batch is done.
    expect(await ai.collect(10)).toEqual([]);
    server.ready = true;
    server.rows = [okRow("c"), okRow("a"), { custom_id: "b", response: null, error: { type: "invalid_request_error", error_type: "invalid_request", message: "max_tokens too big" } }];
    expect(await ai.collect(10)).toEqual([]); // not a minute yet
    advance(60_000);
    const results = await ai.collect(10);
    expect(results.map((r) => [r.taskId, r.mode, r.outcome.status])).toEqual([
      ["a", "batch", "done"],
      ["b", "batch", "failed"],
      ["c", "batch", "done"],
    ]);
    expect(results.find((r) => r.taskId === "b")?.outcome).toMatchObject({ transient: false });
    expect(results.find((r) => r.taskId === "a")?.outcome).toMatchObject({ usage: { inputTokens: 100, outputTokens: 10 } });
  });

  it("sends a lone job once the oldest has waited long enough", async () => {
    const server = batchServer();
    const { ai, sent, advance } = adapter(server.reply, opts);
    await ai.submit(job({ taskId: "a", mode: "batch" }));
    await ai.collect(10);
    advance(120_000);
    await ai.collect(10);
    expect(sent.filter((r) => r.path === "/batches")).toHaveLength(1);
  });

  it("reads every page of results, and fails jobs a finished batch left out", async () => {
    const server = batchServer();
    const { ai, advance } = adapter(server.reply, opts);
    for (const id of ["a", "b", "c", "d"]) await ai.submit(job({ taskId: id, mode: "batch" }));
    await ai.collect(10);
    server.ready = true;
    server.pages = 2;
    server.rows = [okRow("a"), okRow("b"), okRow("c")];
    advance(60_000);
    const results = await ai.collect(10);
    expect(results.filter((r) => r.outcome.status === "done").map((r) => r.taskId).sort()).toEqual(["a", "b", "c"]);
    expect(results.find((r) => r.taskId === "d")?.outcome).toMatchObject({ status: "failed", transient: true });
  });

  it("fails a refused batch's jobs as not transient", async () => {
    const server = batchServer();
    const { ai, advance } = adapter(server.reply, opts);
    for (const id of ["a", "b", "c"]) await ai.submit(job({ taskId: id, mode: "batch" }));
    await ai.collect(10);
    server.ready = true;
    server.status = "failed";
    advance(60_000);
    expect((await ai.collect(10)).map((r) => r.outcome)).toEqual(Array(3).fill(expect.objectContaining({ status: "failed", transient: false, message: expect.stringContaining("bad request in batch") })));
  });

  it("runs jobs real time when the model has no batch variant", async () => {
    const server = batchServer();
    server.submitStatus = 400;
    const { ai, logs } = adapter(server.reply, opts);
    for (const id of ["a", "b", "c"]) await ai.submit(job({ taskId: id, mode: "batch" }));
    await ai.collect(10);
    await ai.drain();
    const results = await ai.collect(10);
    expect(results.map((r) => [r.taskId, r.mode, r.outcome.status])).toEqual([
      ["a", "real_time", "done"],
      ["b", "real_time", "done"],
      ["c", "real_time", "done"],
    ]);
    expect(logs.join()).toContain("real time instead");
  });

  it("keeps jobs waiting and pauses sending when OpenRouter cannot take the batch now", async () => {
    const server = batchServer();
    server.submitStatus = 429;
    const { ai, sent, advance, store } = adapter(server.reply, opts);
    for (const id of ["a", "b", "c"]) await ai.submit(job({ taskId: id, mode: "batch" }));
    await ai.collect(10);
    await ai.collect(10);
    expect(sent.filter((r) => r.path === "/batches")).toHaveLength(1); // paused for a minute
    expect(store.row("a")?.batchId).toBeNull();
    server.submitStatus = 202;
    advance(60_000);
    await ai.collect(10);
    expect(store.row("a")?.batchId).toBe("batch-1");
  });

  it("halves the batch size after a 413", async () => {
    const server = batchServer();
    let first = true;
    const reply = (req: Sent): Reply => {
      if (req.path === "/batches" && first) {
        first = false;
        return { status: 413, json: { error: { message: "too many requests in batch" } } };
      }
      return server.reply(req);
    };
    const { ai, sent } = adapter(reply, { batch: { ...opts.batch, maxRequests: 4 } });
    for (const id of ["a", "b", "c", "d"]) await ai.submit(job({ taskId: id, mode: "batch" }));
    await ai.collect(10);
    expect(sent.filter((r) => r.path === "/batches").map((r) => r.body.requests.length)).toEqual([4, 2, 2]);
  });

  it("sends batch jobs with a page image real time", async () => {
    const server = batchServer();
    const { ai, sent } = adapter(server.reply, { ...opts, imageUrl: async (r) => `https://media.test/${r}` });
    await ai.submit(job({ taskId: "p", kind: "ai_review", input: { itemKind: "anchor", item: {}, pageImageRef: "img/1", facts: [] }, mode: "batch" }));
    expect(sent.map((r) => r.path)).toEqual(["/chat/completions"]);
  });

  it("with batching off, runs batch jobs real time", async () => {
    const { ai, sent } = adapter(batchServer().reply, { batch: { enabled: false } });
    await ai.submit(job({ mode: "batch" }));
    expect(sent.map((r) => r.path)).toEqual(["/chat/completions"]);
  });
});

describe("OpenRouterContentAI, hold when credit runs out", () => {
  const opts = { batch: { minRequests: 2, maxWaitMs: 120_000, pollEveryMs: 60_000 } };

  it("holds instead of failing on 402, queues new work, and sends it all on resume", async () => {
    let credit = false;
    const server = batchServer();
    const { ai, sent, logs } = adapter((req) => (credit ? server.reply(req) : { status: 402, json: { error: { code: 402, message: "Insufficient credits" } } }), opts);
    await ai.submit(job({ taskId: "a" }));
    expect(await ai.collect(10)).toEqual([]); // not failed: held
    expect(await ai.hold()).toMatchObject({ provider: "openrouter", reason: "out_of_credit", message: "openrouter 402: Insufficient credits", waitingTasks: 1 });
    expect(logs.join()).toContain("holding all work");

    await ai.submit(job({ taskId: "b" }));
    await ai.submit(job({ taskId: "c", mode: "batch" }));
    await ai.submit(job({ taskId: "d", mode: "batch" }));
    const callsWhileHeld = sent.length;
    await ai.collect(10);
    expect(sent.length).toBe(callsWhileHeld); // nothing sent while held
    expect((await ai.hold())?.waitingTasks).toBe(4);

    credit = true;
    await ai.resume();
    expect(await ai.hold()).toBeNull();
    await ai.collect(10);
    await ai.drain();
    expect(sent.slice(callsWhileHeld).filter((r) => r.method === "POST").map((r) => r.path).sort()).toEqual(["/batches", "/chat/completions", "/chat/completions"]);
    expect((await ai.collect(10)).map((r) => [r.taskId, r.outcome.status])).toEqual([
      ["a", "done"],
      ["b", "done"],
    ]);
  });

  it("holds when a batch submit is refused for credit, and sends the batch on resume", async () => {
    const server = batchServer();
    server.submitStatus = 402;
    const { ai, sent, store } = adapter(server.reply, opts);
    await ai.submit(job({ taskId: "a", mode: "batch" }));
    await ai.submit(job({ taskId: "b", mode: "batch" }));
    await ai.collect(10);
    expect((await ai.hold())?.reason).toBe("out_of_credit");
    expect(store.row("a")?.batchId).toBeNull();
    server.submitStatus = 202;
    await ai.collect(10);
    expect(sent.filter((r) => r.path === "/batches")).toHaveLength(1); // still held
    await ai.resume();
    await ai.collect(10);
    expect(store.row("a")?.batchId).toBe("batch-1");
  });

  it("announces a hold once, with the tasks waiting", async () => {
    const announced: unknown[] = [];
    const { ai } = adapter(() => ({ status: 402, json: { error: { code: 402, message: "Insufficient credits" } } }), { onHold: async (h) => void announced.push(h), waitForResult: true });
    await ai.submit(job({ taskId: "a" }));
    await ai.resume();
    await ai.collect(10); // sends "a" again in the background: held again, announced again
    await ai.drain();
    await ai.submit(job({ taskId: "b" })); // already held: queued, no call, no announcement
    expect(announced).toEqual([
      expect.objectContaining({ provider: "openrouter", reason: "out_of_credit", waitingTasks: 1 }),
      expect.objectContaining({ reason: "out_of_credit" }),
    ]);
  });

  it("logs a failing hold alert and still holds", async () => {
    const { ai, logs } = adapter(() => ({ status: 402, json: { error: { code: 402, message: "Insufficient credits" } } }), { onHold: async () => Promise.reject(new Error("SES down")) });
    await ai.submit(job());
    expect((await ai.hold())?.reason).toBe("out_of_credit");
    expect(logs.join()).toContain("hold alert failed: SES down");
  });

  it("holds when the key is refused", async () => {
    const { ai } = adapter(() => ({ status: 401, json: { error: { code: 401, message: "No auth credentials found" } } }));
    await ai.submit(job());
    expect((await ai.hold())?.reason).toBe("key_refused");
  });

  it("reports holds through the routing adapter and resumes by provider name", async () => {
    const { ai } = adapter(() => ({ status: 402, json: { error: { code: 402, message: "Insufficient credits" } } }));
    const routing = new RoutingContentAI({ routeFor: async () => route, shadowFor: async () => undefined }, [ai], new Pricing({}), new SequenceRandom([0.5]));
    await routing.submit({ taskId: "x", kind: "model_answer_check", input: { items: [] } }, "real_time");
    expect((await routing.holds()).map((h) => h.provider)).toEqual(["openrouter"]);
    await routing.resume("openrouter");
    expect(await routing.holds()).toEqual([]);
  });
});

contentAiContract("RoutingContentAI over OpenRouter real time (fake HTTP)", () => {
  const { ai } = adapter(
    (req) => ({ json: completion(String(req.body.messages[0].content).includes("AI review") ? '{"verdict":"confident","reasons":[]}' : '{"results":"not an array"}') }),
    { batch: { enabled: false } },
  );
  return new RoutingContentAI({ routeFor: async () => route, shadowFor: async () => undefined }, [ai], new Pricing({}), new SequenceRandom([0.5]));
});
