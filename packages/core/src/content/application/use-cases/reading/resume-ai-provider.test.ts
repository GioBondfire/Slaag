import { describe, expect, it } from "vitest";
import { admin, contentHarness, curator } from "../../../test-support/harness.js";

describe("AI provider holds", () => {
  const hold = { provider: "openrouter", reason: "out_of_credit" as const, message: "openrouter 402: Insufficient credits", since: new Date("2026-12-14T10:00:00Z"), waitingTasks: 12 };

  it("shows curators which provider is holding work", async () => {
    const h = contentHarness();
    expect(await h.content.queries.aiProviderHolds({ actor: curator })).toEqual([]);
    h.ai.hold = hold;
    expect(await h.content.queries.aiProviderHolds({ actor: curator })).toEqual([hold]);
  });

  it("lets only an administrator resume a provider", async () => {
    const h = contentHarness();
    h.ai.hold = hold;
    await expect(h.content.resumeAiProvider({ actor: curator, provider: "openrouter" })).rejects.toThrow();
    expect(h.ai.hold).not.toBeNull();
    await h.content.resumeAiProvider({ actor: admin, provider: "openrouter" });
    expect(await h.content.queries.aiProviderHolds({ actor: curator })).toEqual([]);
  });
});
