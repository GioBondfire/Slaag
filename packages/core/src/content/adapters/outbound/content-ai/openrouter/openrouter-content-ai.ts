import type { AiTaskKind } from "../../../../domain/ai-work/ai-routing-table.js";
import { extractJson } from "../json-output.js";
import { loadPrompt } from "../prompts.js";
import type { ProviderAdapter, ProviderJob, ProviderResult, Usage } from "../provider-adapter.js";
import type { ProviderResultStore } from "../provider-result-store.js";

export const OPENROUTER_PROVIDER = "openrouter";

export interface OpenRouterOptions {
  /** Sent as a bearer token. In a cloud sandbox whose proxy injects the key, any placeholder works. */
  apiKey: string;
  store: ProviderResultStore;
  baseUrl?: string;
  /** Resolves a stored image ref (page image, crop) to a URL the provider can fetch (e.g. a signed link). */
  imageUrl?: (ref: string) => Promise<string>;
  /** Most provider calls in flight from this process at once. */
  concurrency?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** A pending call older than this is taken as lost and fails transiently. Must exceed timeoutMs. */
  lostAfterMs?: number;
  /** Submit returns only once the call has finished (tests, one-off scripts). Default: in the background. */
  waitForResult?: boolean;
  fetch?: typeof fetch;
  now?: () => Date;
}

/** Task kinds whose input is a source file (PDF in Drive), which this adapter cannot send yet. */
const NEEDS_SOURCE_FILE: ReadonlySet<AiTaskKind> = new Set(["index_proposal", "standard_extraction"]);

type Outcome = ProviderResult["outcome"];
class CallFailed extends Error {
  constructor(
    message: string,
    readonly transient: boolean,
    readonly usage: Usage | null = null,
  ) {
    super(message);
  }
}

/**
 * The OpenRouter provider adapter (OpenAI-compatible chat completions). Routes name the OpenRouter
 * model as `model`, e.g. { provider: "openrouter", model: "anthropic/claude-haiku-5.5" }.
 *
 * Real time only: OpenRouter has no batch API here, so batch jobs run real time and are priced as
 * such. `submit` claims the task in the store and returns at once; the call runs in the background
 * (bounded by `concurrency`) and its outcome is written to the store, where any process's `collect`
 * finds it. Cost comes from OpenRouter's billed `usage.cost`.
 */
export class OpenRouterContentAI implements ProviderAdapter {
  readonly provider = OPENROUTER_PROVIDER;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly now: () => Date;
  private readonly concurrency: number;
  private readonly timeoutMs: number;
  private readonly lostAfterMs: number;
  private running = 0;
  private readonly waiting: (() => void)[] = [];
  private readonly inFlight = new Set<Promise<void>>();

  constructor(private readonly options: OpenRouterOptions) {
    this.baseUrl = (options.baseUrl ?? "https://openrouter.ai/api/v1").replace(/\/$/, "");
    this.fetchFn = options.fetch ?? fetch;
    this.now = options.now ?? (() => new Date());
    this.concurrency = Math.max(1, options.concurrency ?? 4);
    this.timeoutMs = options.timeoutMs ?? 180_000;
    this.lostAfterMs = options.lostAfterMs ?? Math.max(this.timeoutMs * 2, 10 * 60_000);
  }

  async submit(job: ProviderJob): Promise<void> {
    await loadPrompt(job.kind, job.route.promptVersion); // fails early on a missing prompt version
    const realTime: ProviderJob = { ...job, mode: "real_time" };
    if (!(await this.options.store.claim(this.provider, realTime, this.now()))) return;
    const p = this.run(realTime).finally(() => this.inFlight.delete(p));
    this.inFlight.add(p);
    if (this.options.waitForResult) await p;
  }

  async collect(limit: number): Promise<ProviderResult[]> {
    await this.options.store.expireStale(this.provider, new Date(this.now().getTime() - this.lostAfterMs), this.now());
    return this.options.store.finished(this.provider, limit);
  }

  async acknowledge(taskIds: readonly string[]): Promise<void> {
    await this.options.store.acknowledge(this.provider, taskIds);
  }

  /** Waits for the calls this process started (tests, graceful shutdown). */
  async drain(): Promise<void> {
    while (this.inFlight.size > 0) await Promise.allSettled([...this.inFlight]);
  }

  private async run(job: ProviderJob): Promise<void> {
    await this.slot();
    let outcome: Outcome;
    try {
      outcome = await this.call(job);
    } catch (e) {
      outcome =
        e instanceof CallFailed
          ? { status: "failed", transient: e.transient, message: e.message, usage: e.usage }
          : { status: "failed", transient: true, message: `openrouter: ${e instanceof Error ? e.message : String(e)}`, usage: null };
    } finally {
      this.release();
    }
    await this.options.store.finish(job.taskId, outcome, this.now());
  }

  private async call(job: ProviderJob): Promise<Outcome> {
    const system = `${await loadPrompt(job.kind, job.route.promptVersion)}\n\nRespond with one JSON object only: no prose, no code fence.`;
    const user = await this.userContent(job);
    let res: Response;
    try {
      res = await this.fetchFn(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.options.apiKey}`, "Content-Type": "application/json", "X-Title": "Slaag" },
        body: JSON.stringify({
          model: job.route.model,
          max_tokens: this.options.maxTokens ?? 16_000,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          usage: { include: true },
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      throw new CallFailed(`openrouter: request failed: ${e instanceof Error ? e.message : String(e)}`, true);
    }
    const body = (await res.json().catch(() => null)) as OpenRouterResponse | null;
    if (!res.ok || !body || body.error) {
      const msg = body?.error?.message ?? res.statusText;
      throw new CallFailed(`openrouter ${res.status}: ${msg}`, isTransient(res.status, body?.error?.code));
    }
    const usage = toUsage(body.usage);
    const choice = body.choices?.[0];
    const text = typeof choice?.message?.content === "string" ? choice.message.content : "";
    if (choice?.finish_reason === "error" || !text) throw new CallFailed(`openrouter: empty response (finish_reason ${choice?.finish_reason ?? "none"})`, false, usage);
    return { status: "done", output: extractJson(text), usage };
  }

  /** The task input as JSON, plus the page image where the task has one. */
  private async userContent(job: ProviderJob): Promise<string | ContentPart[]> {
    if (NEEDS_SOURCE_FILE.has(job.kind)) throw new CallFailed(`openrouter: ${job.kind} needs the source file, which this adapter cannot send yet`, false);
    const input = job.input as Record<string, unknown>;
    const ref = job.kind === "page_reading" ? (input.imageRef as string | null) : job.kind === "ai_review" ? (input.pageImageRef as string | null) : null;
    if (job.kind === "page_reading" && !ref) throw new CallFailed("openrouter: page_reading needs a rendered page image (imageRef is null)", false);
    const text = `Task input (JSON):\n${JSON.stringify(job.input)}`;
    if (!ref) return text;
    if (!this.options.imageUrl) throw new CallFailed(`openrouter: ${job.kind} has a page image but no image URL resolver is configured`, false);
    let url: string;
    try {
      url = await this.options.imageUrl(ref);
    } catch (e) {
      throw new CallFailed(`openrouter: could not resolve image ${ref}: ${e instanceof Error ? e.message : String(e)}`, true);
    }
    return [
      { type: "text", text },
      { type: "image_url", image_url: { url } },
    ];
  }

  private async slot(): Promise<void> {
    if (this.running < this.concurrency) {
      this.running++;
      return;
    }
    await new Promise<void>((resolve) => this.waiting.push(resolve));
  }
  private release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.running--;
  }
}

type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

interface OpenRouterResponse {
  choices?: { finish_reason?: string | null; message?: { content?: unknown } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number; prompt_tokens_details?: { cached_tokens?: number } };
  error?: { code?: number | string; message?: string };
}

function toUsage(u: OpenRouterResponse["usage"]): Usage {
  const cached = u?.prompt_tokens_details?.cached_tokens ?? 0;
  const usage: Usage = { inputTokens: Math.max(0, (u?.prompt_tokens ?? 0) - cached), outputTokens: u?.completion_tokens ?? 0, cachedInputTokens: cached };
  if (typeof u?.cost === "number") usage.reportedCostUsd = u.cost;
  return usage;
}

/**
 * Rate limits, timeouts, provider outages and account problems (key, credit) are transient: they
 * clear without a different input. Other client errors (bad model name, bad request) are not.
 */
function isTransient(status: number, code: number | string | undefined): boolean {
  const s = typeof code === "number" ? code : status;
  return s === 401 || s === 402 || s === 403 || s === 408 || s === 429 || s >= 500;
}
