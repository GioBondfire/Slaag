import { describe, expect, it } from "vitest";
import type { ContentAI } from "../../../application/ports/content-ai.js";

/**
 * The ContentAI contract, run against every implementation (fake, routing adapter over each
 * provider). `make` must return a ContentAI whose `ai_review` tasks answer
 * { verdict: "confident", reasons: [] } and whose `model_answer_check` tasks return output that does
 * NOT match the schema (or, for the fake, a charged failure).
 */
export function contentAiContract(name: string, make: () => ContentAI) {
  describe(`ContentAI contract: ${name}`, () => {
    it("returns a submitted task's result until it is acknowledged", async () => {
      const ai = make();
      const s = await ai.submit({ taskId: "ai_review:x:1", kind: "ai_review", input: { itemKind: "fact_core", item: {}, pageImageRef: null, facts: [] } }, "batch");
      expect(s.taskId).toBe("ai_review:x:1");
      const first = await ai.collect();
      const again = await ai.collect();
      expect(first.map((r) => r.taskId)).toContain("ai_review:x:1");
      expect(again.map((r) => r.taskId)).toContain("ai_review:x:1");
      const r = first.find((x) => x.taskId === "ai_review:x:1");
      expect(r?.outcome).toMatchObject({ status: "done", output: { verdict: "confident", reasons: [] } });
      expect(r?.route).toEqual(s.route);
      await ai.acknowledge(["ai_review:x:1"]);
      expect((await ai.collect()).map((x) => x.taskId)).not.toContain("ai_review:x:1");
    });

    it("submitting the same task ID twice yields one result", async () => {
      const ai = make();
      const task = { taskId: "ai_review:y:1", kind: "ai_review" as const, input: { itemKind: "anchor" as const, item: {}, pageImageRef: null, facts: [] } };
      await ai.submit(task, "real_time");
      await ai.submit(task, "real_time");
      expect((await ai.collect()).filter((r) => r.taskId === task.taskId)).toHaveLength(1);
    });

    it("reports bad output as a charged failure", async () => {
      const ai = make();
      await ai.submit({ taskId: "model_answer_check:z:1", kind: "model_answer_check", input: { items: [] } }, "batch");
      const r = (await ai.collect()).find((x) => x.taskId === "model_answer_check:z:1");
      expect(r?.outcome).toMatchObject({ status: "failed", failure: "charged_ai" });
    });

    it("estimates a cost for a number of tasks", async () => {
      const ai = make();
      expect(await ai.estimateCost("page_reading", 10, "batch")).toBeGreaterThanOrEqual(0);
    });
  });
}
