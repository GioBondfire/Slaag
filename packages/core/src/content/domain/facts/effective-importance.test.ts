import { describe, expect, it } from "vitest";
import { effectiveImportance } from "./effective-importance.js";

const a = (anchorId: string, tier: "core" | "supporting" | "peripheral", weight: number, positionType: "margin_keyword_box" | "body" = "body") => ({
  anchorId,
  tier,
  weight,
  positionType,
});

describe("effectiveImportance (AC-C30)", () => {
  it("picks the strongest anchor in scope: tier first, then weight", () => {
    expect(effectiveImportance([a("a1", "supporting", 99), a("a2", "core", 10), a("a3", "core", 40)])).toEqual({ anchorId: "a3", tier: "core", weight: 40 });
  });

  it("with a preference, picks the strongest anchor of a preferred type", () => {
    const r = effectiveImportance([a("a1", "core", 90, "body"), a("a2", "supporting", 50, "margin_keyword_box")], { positionTypes: ["margin_keyword_box"] });
    expect(r?.anchorId).toBe("a2");
  });

  it("drops the fact out when no anchor qualifies", () => {
    expect(effectiveImportance([a("a1", "core", 90, "body")], { positionTypes: ["margin_keyword_box"] })).toBeNull();
    expect(effectiveImportance([])).toBeNull();
  });

  it("breaks ties deterministically", () => {
    expect(effectiveImportance([a("b", "core", 50), a("a", "core", 50)])?.anchorId).toBe("a");
  });
});
