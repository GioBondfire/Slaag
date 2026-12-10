import { describe, expect, it } from "vitest";
import { SequenceRandom } from "../../../../shared/adapters/fakes/fakes.js";
import type { AiRoute } from "../../../domain/ingestion/provenance.js";
import { FakeContentAI } from "../fakes/fake-content-ai.js";
import { ScriptedProvider } from "../fakes/scripted-provider.js";
import { contentAiContract } from "./content-ai.contract.js";
import { Pricing } from "./pricing.js";
import { RoutingContentAI } from "./routing-content-ai.js";

const champion: AiRoute = { provider: "p1", model: "m-large", promptVersion: "v1" };
const shadowRoute: AiRoute = { provider: "p2", model: "m-small", promptVersion: "v1" };
const answer = (job: { kind: string }) =>
  job.kind === "ai_review" ? { output: { verdict: "confident", reasons: [] } } : { output: { results: "not an array" } };
const pricing = new Pricing({
  "p1/m-large": { inputPerMTok: 3, outputPerMTok: 15, cachedInputPerMTok: 0.3, batchDiscount: 0.5 },
  "p2/m-small": { inputPerMTok: 1, outputPerMTok: 5, cachedInputPerMTok: 0.1, batchDiscount: 0.5 },
});

function routing(shadowRate = 0, random = [0.5]) {
  const p1 = new ScriptedProvider("p1", answer);
  const p2 = new ScriptedProvider("p2", answer);
  const ai = new RoutingContentAI(
    { routeFor: async () => champion, shadowFor: async () => (shadowRate > 0 ? { route: shadowRoute, sampleRate: shadowRate } : undefined) },
    [p1, p2],
    pricing,
    new SequenceRandom(random),
  );
  return { ai, p1, p2 };
}

contentAiContract("FakeContentAI", () => new FakeContentAI({ ai_review: () => ({ verdict: "confident", reasons: [] }) }));
contentAiContract("RoutingContentAI over scripted providers", () => routing().ai);

describe("RoutingContentAI", () => {
  it("routes by task kind, uses batch for batch urgency and prices the result", async () => {
    const { ai, p1 } = routing();
    await ai.submit({ taskId: "t1", kind: "ai_review", input: { itemKind: "anchor", item: {}, pageImageRef: null, facts: [] } }, "batch");
    expect(p1.jobs[0]).toMatchObject({ route: champion, mode: "batch" });
    const [r] = await ai.collect();
    // 1000 in × $3 + 500 out × $15 per MTok = $0.0105, half price in batch → 5250 µUSD
    expect(r?.outcome).toMatchObject({ status: "done", costMicroUsd: 5_250 });
  });

  it("samples the shadow route and marks its results as shadow", async () => {
    const { ai, p2 } = routing(0.5, [0.1]);
    const s = await ai.submit({ taskId: "t2", kind: "ai_review", input: { itemKind: "anchor", item: {}, pageImageRef: null, facts: [] } }, "real_time");
    expect(s.shadow).toEqual({ taskId: "t2#shadow", route: shadowRoute });
    expect(p2.jobs[0]?.mode).toBe("batch");
    const results = await ai.collect();
    expect(results.find((r) => r.taskId === "t2#shadow")?.routeRole).toBe("shadow");
  });

  it("does not sample when the draw is above the rate", async () => {
    const { ai } = routing(0.1, [0.9]);
    const s = await ai.submit({ taskId: "t3", kind: "ai_review", input: { itemKind: "anchor", item: {}, pageImageRef: null, facts: [] } }, "batch");
    expect(s.shadow).toBeNull();
  });

  it("explains why output failed validation", async () => {
    const { ai } = routing();
    await ai.submit({ taskId: "t4", kind: "model_answer_check", input: { items: [] } }, "batch");
    const [r] = await ai.collect();
    expect(r?.outcome.status === "failed" && r.outcome.providerMessage).toContain("results");
  });
});
