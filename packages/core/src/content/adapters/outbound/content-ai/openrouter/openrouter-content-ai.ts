import { randomUUID } from "node:crypto";
import type { AiProviderHold } from "../../../../application/ports/content-ai.js";
import type { AiTaskKind } from "../../../../domain/ai-work/ai-routing-table.js";
import { extractJson } from "../json-output.js";
import { loadPrompt } from "../prompts.js";
import type { ProviderAdapter, ProviderJob, ProviderResult, Usage } from "../provider-adapter.js";
import { type ProviderResultStore, RESERVED_PREFIX, type StoredHold, type StoredJob } from "../provider-result-store.js";

export const OPENROUTER_PROVIDER = "openrouter";

export interface OpenRouterBatchOptions {
  /** Send batch jobs through the Batch API (about half price). Off: every job runs real time. Default on. */
  enabled?: boolean;
  /** Send a model's waiting jobs once this many are waiting… */
  minRequests?: number;
  /** …or once the oldest has waited this long. */
  maxWaitMs?: number;
  /** Most requests per batch (OpenRouter's per-account cap may be lower; a 413 halves it). */
  maxRequests?: number;
  /** Check each open batch at most this often (OpenRouter: once a minute is enough). */
  pollEveryMs?: number;
  /** A batched job not reported after this long is taken as lost (OpenRouter's window is 24 h). */
  giveUpAfterMs?: number;
}

export interface OpenRouterOptions {
  /** Sent as a bearer token. In a cloud sandbox whose proxy injects the key, any placeholder works. */
  apiKey: string;
  store: ProviderResultStore;
  baseUrl?: string;
  /** Resolves a stored image ref (page image, crop) to a URL the provider can fetch (e.g. a signed link). */
  imageUrl?: (ref: string) => Promise<string>;
  /** Most real-time calls in flight from this process at once. */
  concurrency?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** A real-time call pending longer than this is taken as lost and fails transiently. Must exceed timeoutMs. */
  lostAfterMs?: number;
  batch?: OpenRouterBatchOptions;
  /** Submit returns only once a real-time call has finished (tests, one-off scripts). Default: in the background. */
  waitForResult?: boolean;
  /**
   * Called once when this provider goes on hold (by the process that started the hold), e.g. to
   * email staff. Errors are logged, never thrown.
   */
  onHold?: (hold: AiProviderHold) => Promise<void>;
  /** Where batch-level problems are reported (they never fail `collect`). */
  log?: (message: string) => void;
  fetch?: typeof fetch;
  now?: () => Date;
}

/** Task kinds whose input is a source file (PDF in Drive), which this adapter cannot send yet. */
const NEEDS_SOURCE_FILE: ReadonlySet<AiTaskKind> = new Set(["index_proposal", "standard_extraction"]);

type Outcome = ProviderResult["outcome"];
type ChatBody = { model: string; max_tokens: number; messages: { role: "system" | "user"; content: string | ContentPart[] }[] };

class CallFailed extends Error {
  constructor(
    message: string,
    readonly transient: boolean,
    readonly usage: Usage | null = null,
  ) {
    super(message);
  }
}
/** OpenRouter cannot be paid for (402) or refuses the key (401/403): hold the work, do not fail it. */
class MustHold extends Error {
  constructor(readonly hold: Omit<StoredHold, "since">) {
    super(hold.message);
  }
}
function holdFor(status: number, code: number | string | undefined, message: string): MustHold | null {
  const s = typeof code === "number" ? code : status;
  if (s === 402) return new MustHold({ reason: "out_of_credit", message });
  if (s === 401 || s === 403) return new MustHold({ reason: "key_refused", message });
  return null;
}

const failure = (e: unknown): Outcome =>
  e instanceof CallFailed
    ? { status: "failed", transient: e.transient, message: e.message, usage: e.usage }
    : { status: "failed", transient: true, message: `openrouter: ${e instanceof Error ? e.message : String(e)}`, usage: null };

/**
 * The OpenRouter provider adapter (OpenAI-compatible chat completions). Routes name the OpenRouter
 * model as `model`, e.g. { provider: "openrouter", model: "anthropic/claude-haiku-5.5" }.
 *
 * - Real-time jobs: `submit` claims the task in the store and calls chat completions in the
 *   background (bounded by `concurrency`); the outcome goes to the store, where any process's
 *   `collect` finds it. Cost is what OpenRouter bills (`usage.cost`).
 * - Batch jobs (about half price): `submit` stores the request body. `collect` (the worker, every
 *   few seconds) sends each model's waiting jobs as one OpenRouter batch once enough wait or the
 *   oldest has waited `maxWaitMs`, checks open batches about once a minute, and stores each
 *   result. Jobs with a page image always run real time: the image link is short-lived.
 * - Hold: when OpenRouter answers 402 (credit ran out) or 401/403 (key refused), the provider is
 *   held (stored, so every process sees it). Nothing fails: the job that hit it goes back to the
 *   queue, new jobs are queued, and nothing is sent until a person calls `resume` (after adding
 *   credit). Open batches are still read: they were paid for when submitted.
 */
export class OpenRouterContentAI implements ProviderAdapter {
  readonly provider = OPENROUTER_PROVIDER;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly now: () => Date;
  private readonly concurrency: number;
  private readonly timeoutMs: number;
  private readonly lostAfterMs: number;
  private readonly batch: Required<OpenRouterBatchOptions>;
  private readonly log: (message: string) => void;
  private running = 0;
  private readonly waiting: (() => void)[] = [];
  private readonly inFlight = new Set<Promise<void>>();
  private readonly lastPolled = new Map<string, number>();
  private batchCap: number;
  private sendPausedUntil = 0;

  constructor(private readonly options: OpenRouterOptions) {
    this.baseUrl = (options.baseUrl ?? "https://openrouter.ai/api/v1").replace(/\/$/, "");
    this.fetchFn = options.fetch ?? fetch;
    this.now = options.now ?? (() => new Date());
    this.concurrency = Math.max(1, options.concurrency ?? 4);
    this.timeoutMs = options.timeoutMs ?? 180_000;
    this.lostAfterMs = options.lostAfterMs ?? Math.max(this.timeoutMs * 2, 10 * 60_000);
    this.batch = {
      enabled: options.batch?.enabled ?? true,
      minRequests: options.batch?.minRequests ?? 200,
      maxWaitMs: options.batch?.maxWaitMs ?? 2 * 60_000,
      maxRequests: options.batch?.maxRequests ?? 1_000,
      pollEveryMs: options.batch?.pollEveryMs ?? 60_000,
      giveUpAfterMs: options.batch?.giveUpAfterMs ?? 30 * 3_600_000,
    };
    this.batchCap = this.batch.maxRequests;
    this.log = options.log ?? ((m) => console.warn(m));
  }

  async submit(job: ProviderJob): Promise<void> {
    let body: ChatBody;
    let hasImage: boolean;
    try {
      ({ body, hasImage } = await this.chatBody(job));
    } catch (e) {
      // Nothing to send: record the failure so it is collected like any other result.
      if (await this.options.store.claim(this.provider, { ...job, mode: "real_time" }, null, this.now())) await this.options.store.finish(job.taskId, failure(e), this.now());
      return;
    }
    const asBatch = job.mode === "batch" && this.batch.enabled && !hasImage;
    if (asBatch) {
      await this.options.store.claim(this.provider, job, body, this.now());
      return;
    }
    const realTime: ProviderJob = { ...job, mode: "real_time" };
    if (await this.options.store.getHold(this.provider)) {
      // Held: queue it with its body; it is sent on resume.
      await this.options.store.claim(this.provider, realTime, body, this.now());
      return;
    }
    if (!(await this.options.store.claim(this.provider, realTime, null, this.now()))) return;
    const p = this.runRealTime(job.taskId, body);
    if (this.options.waitForResult) await p;
  }

  async collect(limit: number): Promise<ProviderResult[]> {
    const now = this.now().getTime();
    await this.options.store.expireStale(
      this.provider,
      { realTimeBefore: new Date(now - this.lostAfterMs), reservedBefore: new Date(now - 30 * 60_000), batchedBefore: new Date(now - this.batch.giveUpAfterMs) },
      this.now(),
    );
    if (!(await this.options.store.getHold(this.provider))) {
      await this.guard("sending queued jobs", () => this.sendQueued());
      if (this.batch.enabled) await this.guard("sending batches", () => this.sendWaitingBatches());
    }
    if (this.batch.enabled) await this.guard("checking batches", () => this.checkOpenBatches());
    return this.options.store.finished(this.provider, limit);
  }

  async hold(): Promise<AiProviderHold | null> {
    const h = await this.options.store.getHold(this.provider);
    return h ? { provider: this.provider, ...h, waitingTasks: await this.options.store.countUnsent(this.provider) } : null;
  }

  async resume(): Promise<void> {
    await this.options.store.clearHold(this.provider);
    this.sendPausedUntil = 0;
  }

  private async holdProvider(h: MustHold): Promise<void> {
    const since = this.now();
    if (!(await this.options.store.setHold(this.provider, { ...h.hold, since }))) return; // already held: already announced
    this.log(`openrouter: holding all work (${h.hold.reason}): ${h.hold.message}. Resume once fixed.`);
    if (!this.options.onHold) return;
    try {
      await this.options.onHold({ provider: this.provider, ...h.hold, since, waitingTasks: await this.options.store.countUnsent(this.provider) });
    } catch (e) {
      this.log(`openrouter: hold alert failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Sends real-time jobs that were queued while the provider was held. */
  private async sendQueued(): Promise<void> {
    const jobs = await this.options.store.takeQueued(this.provider, this.concurrency * 25, this.now());
    for (const j of jobs) this.runRealTime(j.taskId, j.request as ChatBody);
  }

  async acknowledge(taskIds: readonly string[]): Promise<void> {
    await this.options.store.acknowledge(this.provider, taskIds);
  }

  /** Waits for the real-time calls this process started (tests, graceful shutdown). */
  async drain(): Promise<void> {
    while (this.inFlight.size > 0) await Promise.allSettled([...this.inFlight]);
  }

  // ---- Real time ----

  private runRealTime(taskId: string, body: ChatBody): Promise<void> {
    const p = (async () => {
      await this.slot();
      let outcome: Outcome;
      try {
        outcome = await this.callChat(body);
      } catch (e) {
        if (e instanceof MustHold) {
          await this.options.store.requeue(taskId, body, this.now());
          await this.holdProvider(e);
          return;
        }
        outcome = failure(e);
      } finally {
        this.release();
      }
      await this.options.store.finish(taskId, outcome, this.now());
    })().finally(() => this.inFlight.delete(p));
    this.inFlight.add(p);
    return p;
  }

  private async callChat(body: ChatBody): Promise<Outcome> {
    let res: Response;
    try {
      res = await this.request("POST", "/chat/completions", { ...body, usage: { include: true } });
    } catch (e) {
      throw new CallFailed(`openrouter: request failed: ${e instanceof Error ? e.message : String(e)}`, true);
    }
    const json = (await res.json().catch(() => null)) as ChatCompletion | null;
    if (!res.ok || !json || json.error) {
      const message = `openrouter ${res.status}: ${json?.error?.message ?? res.statusText}`;
      throw holdFor(res.status, json?.error?.code, message) ?? new CallFailed(message, isTransient(res.status, json?.error?.code));
    }
    return completionOutcome(json);
  }

  // ---- Batch ----

  /** Sends each model's waiting jobs as batches once enough wait or the oldest waited long enough. */
  private async sendWaitingBatches(): Promise<void> {
    if (this.now().getTime() < this.sendPausedUntil) return;
    for (const group of await this.options.store.waitingForBatch(this.provider)) {
      const due = group.count >= this.batch.minRequests || this.now().getTime() - group.oldestClaimedAt.getTime() >= this.batch.maxWaitMs;
      if (!due) continue;
      for (;;) {
        const marker = `${RESERVED_PREFIX}${randomUUID()}`;
        const jobs = await this.options.store.reserveForBatch(this.provider, group.model, this.batchCap, marker, this.now());
        if (jobs.length === 0) break;
        if (!(await this.sendBatch(group.model, jobs, marker))) return;
        if (jobs.length < this.batchCap) break;
      }
    }
  }

  /** One batch submit. False when sending should stop for now. */
  private async sendBatch(model: string, jobs: StoredJob[], marker: string): Promise<boolean> {
    // endpoint and model must come before requests (OpenRouter streams the body).
    const payload = { endpoint: "/v1/chat/completions", model, requests: jobs.map((j) => ({ custom_id: j.taskId, body: j.request })) };
    let res: Response;
    try {
      res = await this.request("POST", "/batches", payload);
    } catch (e) {
      await this.options.store.releaseReservation(marker);
      this.pause(`openrouter batch submit failed: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
    const json = (await res.json().catch(() => null)) as { id?: string; error?: { message?: string } } | null;
    if (res.status === 202 || (res.ok && json?.id)) {
      if (!json?.id) throw new Error("openrouter batch accepted without an id");
      await this.options.store.assignBatch(marker, json.id, this.now());
      return true;
    }
    const message = `openrouter batch ${res.status}: ${json?.error?.message ?? res.statusText}`;
    if (res.status === 413 && jobs.length > 1) {
      // Over the account's per-batch cap: send fewer at a time.
      this.batchCap = Math.max(1, Math.floor(jobs.length / 2));
      await this.options.store.releaseReservation(marker);
      this.log(`${message}; now at most ${this.batchCap} requests per batch`);
      return true;
    }
    if (res.status === 400 || res.status === 404) {
      // The model has no batch variant (or none we may use): run these jobs real time instead.
      await this.options.store.convertToRealTime(marker, this.now());
      for (const j of jobs) this.runRealTime(j.taskId, j.request as ChatBody);
      this.log(`${message}; ran ${jobs.length} ${model} jobs real time instead`);
      return true;
    }
    await this.options.store.releaseReservation(marker);
    const hold = holdFor(res.status, undefined, message);
    if (hold) {
      await this.holdProvider(hold);
      return false;
    }
    // 429 (limits), 5xx: wait a minute and send again.
    this.pause(message);
    return false;
  }

  private pause(message: string): void {
    this.sendPausedUntil = this.now().getTime() + 60_000;
    this.log(`${message}; trying again in a minute`);
  }

  /** Checks each open batch (at most once per poll interval) and stores the results it reports. */
  private async checkOpenBatches(): Promise<void> {
    const now = this.now().getTime();
    for (const { batchId, taskIds } of await this.options.store.openBatches(this.provider)) {
      if (now - (this.lastPolled.get(batchId) ?? 0) < this.batch.pollEveryMs) continue;
      this.lastPolled.set(batchId, now);
      const done = await this.readBatch(batchId, new Set(taskIds));
      if (done) this.lastPolled.delete(batchId);
    }
  }

  /** Reads a batch's results. True when the batch is final and every job of it has an outcome. */
  private async readBatch(batchId: string, open: Set<string>): Promise<boolean> {
    const rows: BatchResultRow[] = [];
    let cursor: string | null = null;
    do {
      const q = new URLSearchParams({ limit: "500" });
      if (cursor) q.set("cursor", cursor);
      const res = await this.request("GET", `/batches/${encodeURIComponent(batchId)}/results?${q}`);
      if (res.status === 409 || res.status === 503 || res.status === 429 || res.status === 402 || res.status >= 500) return false; // not ready, or come back later
      if (res.status === 404 || res.status === 410) {
        await this.finishAll(open, { status: "failed", transient: true, message: `openrouter batch ${batchId}: results gone (${res.status})`, usage: null });
        return true;
      }
      if (!res.ok) throw new Error(`openrouter batch ${batchId} results ${res.status}: ${res.statusText}`);
      const page = (await res.json()) as { data?: BatchResultRow[]; has_more?: boolean; next_cursor?: string | null };
      rows.push(...(page.data ?? []));
      cursor = page.has_more && page.next_cursor ? page.next_cursor : null;
    } while (cursor);

    for (const row of rows) {
      if (!open.has(row.custom_id)) continue;
      await this.options.store.finish(row.custom_id, resultOutcome(row), this.now());
      open.delete(row.custom_id);
    }
    if (open.size === 0) return true;

    // Jobs without a result row: final only if the batch is.
    const res = await this.request("GET", `/batches/${encodeURIComponent(batchId)}`);
    if (!res.ok) return false;
    const batch = (await res.json()) as { status?: string; error?: { message?: string } | null };
    if (batch.status === "in_progress" || batch.status === "validating" || batch.status === "finalizing") return false;
    // A batch OpenRouter refused (failed validation) would be refused again: not transient.
    const outcome: Outcome =
      batch.status === "failed"
        ? { status: "failed", transient: false, message: `openrouter batch ${batchId} failed: ${batch.error?.message ?? "no reason given"}`, usage: null }
        : { status: "failed", transient: true, message: `openrouter batch ${batchId} ${batch.status ?? "ended"} without a result for this task`, usage: null };
    await this.finishAll(open, outcome);
    return true;
  }

  private async finishAll(taskIds: Iterable<string>, outcome: Outcome): Promise<void> {
    for (const id of taskIds) await this.options.store.finish(id, outcome, this.now());
  }

  // ---- Shared ----

  private request(method: "GET" | "POST", path: string, body?: unknown): Promise<Response> {
    return this.fetchFn(`${this.baseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.options.apiKey}`, "Content-Type": "application/json", "X-Title": "Slaag" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
  }

  private async guard(what: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (e) {
      this.log(`openrouter: ${what}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** The chat completions body for a job: the prompt, the task input as JSON, and the page image if any. */
  private async chatBody(job: ProviderJob): Promise<{ body: ChatBody; hasImage: boolean }> {
    if (NEEDS_SOURCE_FILE.has(job.kind)) throw new CallFailed(`openrouter: ${job.kind} needs the source file, which this adapter cannot send yet`, false);
    const prompt = await loadPrompt(job.kind, job.route.promptVersion);
    const system = `${prompt}\n\nRespond with one JSON object only: no prose, no code fence.`;
    const input = job.input as Record<string, unknown>;
    const ref = job.kind === "page_reading" ? (input.imageRef as string | null) : job.kind === "ai_review" ? (input.pageImageRef as string | null) : null;
    if (job.kind === "page_reading" && !ref) throw new CallFailed("openrouter: page_reading needs a rendered page image (imageRef is null)", false);
    const text = `Task input (JSON):\n${JSON.stringify(job.input)}`;
    let user: string | ContentPart[] = text;
    if (ref) {
      if (!this.options.imageUrl) throw new CallFailed(`openrouter: ${job.kind} has a page image but no image URL resolver is configured`, false);
      let url: string;
      try {
        url = await this.options.imageUrl(ref);
      } catch (e) {
        throw new CallFailed(`openrouter: could not resolve image ${ref}: ${e instanceof Error ? e.message : String(e)}`, true);
      }
      user = [
        { type: "text", text },
        { type: "image_url", image_url: { url } },
      ];
    }
    const body: ChatBody = {
      model: job.route.model,
      max_tokens: this.options.maxTokens ?? 16_000,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    };
    return { body, hasImage: ref !== null };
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

interface ChatCompletion {
  choices?: { finish_reason?: string | null; message?: { content?: unknown } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number; prompt_tokens_details?: { cached_tokens?: number } };
  error?: { code?: number | string; message?: string };
}

interface BatchResultRow {
  custom_id: string;
  response?: { status_code?: number; body?: ChatCompletion } | null;
  error?: { type?: string; message?: string; error_type?: string } | null;
}

function toUsage(u: ChatCompletion["usage"]): Usage {
  const cached = u?.prompt_tokens_details?.cached_tokens ?? 0;
  const usage: Usage = { inputTokens: Math.max(0, (u?.prompt_tokens ?? 0) - cached), outputTokens: u?.completion_tokens ?? 0, cachedInputTokens: cached };
  // Without a billed figure, Pricing prices the tokens from the table (batch rates for batch jobs).
  if (typeof u?.cost === "number") usage.reportedCostUsd = u.cost;
  return usage;
}

function completionOutcome(json: ChatCompletion): Outcome {
  const usage = toUsage(json.usage);
  const choice = json.choices?.[0];
  const text = typeof choice?.message?.content === "string" ? choice.message.content : "";
  if (choice?.finish_reason === "error" || !text) throw new CallFailed(`openrouter: empty response (finish_reason ${choice?.finish_reason ?? "none"})`, false, usage);
  return { status: "done", output: extractJson(text), usage };
}

/** One batch result row → outcome. A request the provider rejected as invalid would fail again. */
function resultOutcome(row: BatchResultRow): Outcome {
  const body = row.response?.body;
  if (!row.error && body && (row.response?.status_code ?? 200) < 400) {
    try {
      return completionOutcome(body);
    } catch (e) {
      return failure(e);
    }
  }
  const type = row.error?.error_type ?? row.error?.type ?? `status_${row.response?.status_code ?? "unknown"}`;
  const invalid = /invalid/.test(type);
  return { status: "failed", transient: !invalid, message: `openrouter batch request ${type}: ${row.error?.message ?? "no message"}`, usage: body?.usage ? toUsage(body.usage) : null };
}

/**
 * Rate limits, timeouts and provider outages are transient: they clear without a different input.
 * Other client errors (bad model name, bad request) are not. Credit and key problems hold instead.
 */
function isTransient(status: number, code: number | string | undefined): boolean {
  const s = typeof code === "number" ? code : status;
  return s === 408 || s === 429 || s >= 500;
}
