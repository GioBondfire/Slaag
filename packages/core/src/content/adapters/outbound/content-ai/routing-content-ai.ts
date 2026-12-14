import type { MicroUsd } from "../../../../shared/kernel/money.js";
import type { RandomSource } from "../../../../shared/ports/random.js";
import type { AiProviderHold, CollectedResult, ContentAI, ContentAiTask, Submission, Urgency } from "../../../application/ports/content-ai.js";
import type { AiTaskKind } from "../../../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../../../domain/ai-work/provenance.js";
import type { Pricing } from "./pricing.js";
import type { ProviderAdapter, ProviderResult } from "./provider-adapter.js";
import { validateTaskOutput } from "../../../application/ports/content-ai-tasks/index.js";

/** The current champion and shadow routes per task kind (the AI routing table, read by the composition root). */
export interface RouteSource {
  routeFor(kind: AiTaskKind): Promise<AiRoute | undefined>;
  shadowFor(kind: AiTaskKind): Promise<{ route: AiRoute; sampleRate: number } | undefined>;
}

export const SHADOW_SUFFIX = "#shadow";

/**
 * ContentAI, provider-neutral: routes each task kind to its configured route (provider, model,
 * prompt version), samples the shadow route, picks batch or real time from urgency, validates
 * every output against the task kind's schema (an invalid output is a charged failure) and prices
 * it. Results carry their route, so collect() needs no ticket store.
 */
export class RoutingContentAI implements ContentAI {
  private readonly providers: Map<string, ProviderAdapter>;

  constructor(
    private readonly routes: RouteSource,
    providers: readonly ProviderAdapter[],
    private readonly pricing: Pricing,
    private readonly random: RandomSource,
    private readonly fallback: Partial<Record<AiTaskKind, AiRoute>> = {},
  ) {
    this.providers = new Map(providers.map((p) => [p.provider, p]));
  }

  private provider(route: AiRoute): ProviderAdapter {
    const p = this.providers.get(route.provider);
    if (!p) throw new Error(`No adapter for AI provider "${route.provider}"`);
    return p;
  }

  private async champion(kind: AiTaskKind): Promise<AiRoute> {
    const route = (await this.routes.routeFor(kind)) ?? this.fallback[kind];
    if (!route) throw new Error(`No AI route configured for task kind "${kind}"`);
    return route;
  }

  async submit<K extends AiTaskKind>(task: ContentAiTask<K>, urgency: Urgency): Promise<Submission> {
    const route = await this.champion(task.kind);
    const mode = urgency === "real_time" ? "real_time" : "batch";
    await this.provider(route).submit({ taskId: task.taskId, kind: task.kind, input: task.input, route, mode });
    const shadowCfg = await this.routes.shadowFor(task.kind);
    let shadow: Submission["shadow"] = null;
    if (shadowCfg && this.random.next() < shadowCfg.sampleRate) {
      shadow = { taskId: `${task.taskId}${SHADOW_SUFFIX}`, route: shadowCfg.route };
      // Shadows never hold anything up: always batch.
      await this.provider(shadowCfg.route).submit({ taskId: shadow.taskId, kind: task.kind, input: task.input, route: shadowCfg.route, mode: "batch" });
    }
    return { taskId: task.taskId, route, shadow };
  }

  async collect(limit = 100): Promise<CollectedResult[]> {
    const out: CollectedResult[] = [];
    for (const p of this.providers.values()) {
      if (out.length >= limit) break;
      for (const r of await p.collect(limit - out.length)) out.push(this.toCollected(r));
    }
    return out;
  }

  private toCollected(r: ProviderResult): CollectedResult {
    const base = { taskId: r.taskId, kind: r.kind, route: r.route, routeRole: r.taskId.endsWith(SHADOW_SUFFIX) ? ("shadow" as const) : ("champion" as const) };
    if (r.outcome.status === "failed") {
      const cost = r.outcome.usage ? this.pricing.cost(r.route, r.outcome.usage, r.mode) : 0;
      return { ...base, outcome: { status: "failed", reason: r.outcome.message, failure: r.outcome.transient ? "transient_ai" : "charged_ai", costMicroUsd: cost, providerMessage: r.outcome.message } };
    }
    const cost = this.pricing.cost(r.route, r.outcome.usage, r.mode);
    const valid = validateTaskOutput(r.kind, r.outcome.output);
    if (!valid.ok) {
      return { ...base, outcome: { status: "failed", reason: "output_failed_schema_validation", failure: "charged_ai", costMicroUsd: cost, providerMessage: valid.issues.slice(0, 5).join("; ") } };
    }
    return { ...base, outcome: { status: "done", output: valid.output, costMicroUsd: cost } };
  }

  async acknowledge(taskIds: readonly string[]): Promise<void> {
    for (const p of this.providers.values()) await p.acknowledge(taskIds);
  }

  async holds(): Promise<AiProviderHold[]> {
    const out: AiProviderHold[] = [];
    for (const p of this.providers.values()) {
      const h = await p.hold?.();
      if (h) out.push(h);
    }
    return out;
  }

  async resume(provider: string): Promise<void> {
    await this.providers.get(provider)?.resume?.();
  }

  async estimateCost(kind: AiTaskKind, count: number, urgency: Urgency): Promise<MicroUsd> {
    return this.pricing.estimate(kind, await this.champion(kind), count, urgency === "real_time" ? "real_time" : "batch");
  }
}

/** RouteSource over the stored AI routing table (read in its own short transaction). */
export function routingTableRouteSource(
  uow: { run<T>(work: (ctx: { repos: { content: { aiRoutingTable: { find(id: string): Promise<AiRoutingTableLike | undefined> } } } }) => Promise<T>): Promise<T> },
): RouteSource {
  const table = () => uow.run((ctx) => ctx.repos.content.aiRoutingTable.find("default"));
  return {
    routeFor: async (kind) => (await table())?.routeFor(kind),
    shadowFor: async (kind) => (await table())?.shadowFor(kind),
  };
}

interface AiRoutingTableLike {
  routeFor(kind: AiTaskKind): AiRoute | undefined;
  shadowFor(kind: AiTaskKind): { route: AiRoute; sampleRate: number } | undefined;
}
