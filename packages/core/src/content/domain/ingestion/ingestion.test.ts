import { describe, expect, it } from "vitest";
import { InvariantViolation } from "../../../shared/kernel/errors.js";
import { anchorContent, core, curatorRef, T0 } from "../../test-support/builders.js";
import { AiRoutingTable } from "../ai-work/ai-routing-table.js";
import { FactCandidate } from "./fact-candidate.js";
import { ImportanceProposalPolicy } from "./importance-proposal-policy.js";
import { ReconciliationOrder } from "./reconciliation-order.js";
import { RetryPolicy } from "../ai-work/retry-policy.js";
import { SourcePipeline } from "./source-pipeline.js";

const route = { provider: "anthropic", model: "m", promptVersion: "v1" };

describe("FactCandidate", () => {
  it("is resolved exactly once", () => {
    const c = FactCandidate.extract("c", { sourceDocumentId: "s", pageVersionId: "pv", language: "af", subject: "NS", core: core(), anchor: anchorContent(), links: [] });
    c.resolve("rejected", curatorRef, T0, { reason: "not a fact" });
    expect(() => c.resolve("approved_as_new_fact", curatorRef, T0)).toThrow(InvariantViolation);
    expect(c.pullEvents().map((e) => e.type)).toEqual(["FactCandidateResolved"]);
  });

  it("keeps earlier content with the feedback when edited", () => {
    const c = FactCandidate.extract("c", { sourceDocumentId: "s", pageVersionId: "pv", language: "af", subject: "NS", core: core("A"), anchor: anchorContent(), links: [] });
    c.edit({ core: core("B") }, curatorRef, T0, "te lank");
    expect(c.core.canonicalStatement).toBe("B");
    expect(c.snapshot().history[0]).toMatchObject({ feedback: "te lank" });
  });
});

describe("ImportanceProposalPolicy (AC-C26)", () => {
  it("margin keywords are Core with the highest weight", () => {
    expect(ImportanceProposalPolicy.propose("margin_keyword", { tier: "supporting", weight: 10 })).toEqual({ tier: "core", weight: 90, signal: "margin_keyword" });
  });
  it("keeps an AI suggestion the signal allows", () => {
    expect(ImportanceProposalPolicy.propose("bold_term", { tier: "supporting", weight: 66 })).toEqual({ tier: "supporting", weight: 66, signal: "bold_term" });
    expect(ImportanceProposalPolicy.propose("enrichment", { tier: "core", weight: 66 }).tier).toBe("peripheral");
  });
});

describe("ReconciliationOrder", () => {
  it("puts the old page's anchors first and trims a large node by key terms", () => {
    const old = [{ factId: "f_old", anchorId: "a_old", statement: "x", keyTerms: [] }];
    const facts = Array.from({ length: 5 }, (_, i) => ({ factId: `f${i}`, statement: i === 3 ? "fotosintese gebeur" : "iets anders", keyTerms: [] }));
    const list = ReconciliationOrder.shortlist({ keyTerms: ["fotosintese"], statement: "Fotosintese is …" }, old, facts, 2);
    expect(list.map((e) => e.factId)).toEqual(["f_old", "f3"]);
  });
});

describe("RetryPolicy (O4)", () => {
  it("retries free steps 3 times with backoff; never charged bad output", () => {
    expect(RetryPolicy.decide("free", 1)).toEqual({ retry: true, delayMs: 60_000 });
    expect(RetryPolicy.decide("free", 3)).toEqual({ retry: true, delayMs: 3_600_000 });
    expect(RetryPolicy.decide("free", 4)).toEqual({ retry: false, reason: "attempts_exhausted" });
    expect(RetryPolicy.decide("charged_ai", 1)).toEqual({ retry: false, reason: "charged_bad_output" });
    expect(RetryPolicy.decide("transient_ai", 1).retry).toBe(true);
    expect(RetryPolicy.decide("transient_ai", 3).retry).toBe(false);
  });
});

describe("SourcePipeline", () => {
  it("pauses after 5 failures in a row; a success resets the count", () => {
    const p = SourcePipeline.start("src");
    for (let i = 0; i < 4; i++) p.recordFailure(T0);
    p.recordSuccess();
    for (let i = 0; i < 4; i++) p.recordFailure(T0);
    expect(p.paused).toBe(false);
    p.recordFailure(T0);
    expect(p.paused).toBe(true);
  });
});

describe("AiRoutingTable", () => {
  it("refuses a route without a passing eval run", () => {
    const t = AiRoutingTable.seed({}, curatorRef, T0);
    expect(() => t.setRoute("page_reading", route, null, curatorRef, T0)).toThrow(InvariantViolation);
    t.setRoute("page_reading", route, "eval_1", curatorRef, T0);
    expect(t.routeFor("page_reading")).toEqual(route);
  });
  it("a shadow route at 0% is inactive", () => {
    const t = AiRoutingTable.seed({}, curatorRef, T0);
    t.setShadow("page_reading", { route, sampleRate: 0 }, "eval_1", curatorRef, T0);
    expect(t.shadowFor("page_reading")).toBeUndefined();
  });
});
