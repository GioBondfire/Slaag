import { describe, expect, it } from "vitest";
import { InvariantViolation } from "../../../shared/kernel/errors.js";
import { anchorContent, core, curatorRef, T0 } from "../../test-support/builders.js";
import { Fact } from "./fact.js";
import { assertNoLinkLoop, type FactLink, FactLinkSet } from "./fact-link-set.js";
import { LineageRules } from "./lineage-rules.js";
import { SourceAnchor } from "./source-anchor.js";

const meta = { language: "af", subject: "NS" };

describe("Fact", () => {
  it("is created approved from a candidate and announces VersionApproved", () => {
    const f = Fact.fromCandidate("f1", core(), meta, curatorRef, T0);
    expect(f.item.isAvailable).toBe(true);
    expect(f.pullEvents().map((e) => e.type)).toEqual(["VersionApproved"]);
  });

  it("requires 1–2 paraphrases", () => {
    expect(() => Fact.fromCandidate("f", core("x", { paraphrases: [] }), meta, curatorRef, T0)).toThrow(InvariantViolation);
    expect(() => Fact.fromCandidate("f", core("x", { paraphrases: ["a", "b", "c"] }), meta, curatorRef, T0)).toThrow(InvariantViolation);
  });

  it("merge creates a new fact with lineage and retires the old ones with mergedInto", () => {
    const a = Fact.fromCandidate("a", core("A"), meta, curatorRef, T0);
    const b = Fact.fromCandidate("b", core("B"), meta, curatorRef, T0);
    const c = Fact.fromMerge("c", core("C"), [a, b], curatorRef, T0, "material");
    a.retireMergedInto("c", curatorRef, T0);
    b.retireMergedInto("c", curatorRef, T0);
    expect(c.lineage.mergedFrom).toEqual(["a", "b"]);
    expect(a.lineage.mergedInto).toBe("c");
    expect(a.item.isRetired).toBe(true);
    expect(() => Fact.fromMerge("d", core("D"), [a, c], curatorRef, T0, "minor")).toThrow(InvariantViolation);
  });

  it("refuses to merge facts in different languages", () => {
    const a = Fact.fromCandidate("a", core("A"), meta, curatorRef, T0);
    const b = Fact.fromCandidate("b", core("B"), { language: "en", subject: "NS" }, curatorRef, T0);
    expect(() => Fact.fromMerge("c", core("C"), [a, b], curatorRef, T0, "material")).toThrow(InvariantViolation);
  });
});

describe("SourceAnchor", () => {
  it("allows a region over two consecutive pages only", () => {
    expect(() => SourceAnchor.createApproved("a", "f", anchorContent({ pageVersionIds: ["p1", "p2"], pageNumbers: [12, 13] }), curatorRef, T0)).not.toThrow();
    expect(() => SourceAnchor.createApproved("a", "f", anchorContent({ pageVersionIds: ["p1", "p2"], pageNumbers: [12, 14] }), curatorRef, T0)).toThrow(InvariantViolation);
  });

  it("placement creates an auto-approved version, inheriting the node's standard references", () => {
    const a = SourceAnchor.createApproved("a", "f", anchorContent(), curatorRef, T0);
    a.place("node_1", [{ standardId: "caps", nodeId: "s1" }], curatorRef, T0);
    expect(a.liveContent?.indexNodeId).toBe("node_1");
    expect(a.liveContent?.standardRefs).toEqual([{ standardId: "caps", nodeId: "s1" }]);
    expect(a.item.liveVersion?.approval).toBe("derived");
    expect(a.item.versions).toHaveLength(2);
  });

  it("placement keeps a curator's standard override", () => {
    const a = SourceAnchor.createApproved("a", "f", anchorContent({ standardOverride: true, standardRefs: [{ standardId: "caps", nodeId: "mine" }] }), curatorRef, T0);
    a.place("node_1", [{ standardId: "caps", nodeId: "s1" }], curatorRef, T0);
    expect(a.liveContent?.standardRefs).toEqual([{ standardId: "caps", nodeId: "mine" }]);
  });

  it("placement fills an open draft instead of creating a version", () => {
    const a = SourceAnchor.createDraft("a", "f", anchorContent(), curatorRef, T0);
    a.place("node_1", [], curatorRef, T0);
    expect(a.item.versions).toHaveLength(1);
    expect(a.item.openDraft?.content.indexNodeId).toBe("node_1");
  });

  it("re-anchoring keeps the AnchorId and opens a draft for light review", () => {
    const a = SourceAnchor.createApproved("a", "f", anchorContent(), curatorRef, T0);
    a.reanchor({ pageVersionIds: ["pv_2"], pageNumbers: [12], region: { pageVersionId: "pv_2", x: 0, y: 0, width: 1, height: 1 }, verbatim: "Nuwe teks" }, curatorRef, T0);
    expect(a.id).toBe("a");
    expect(a.item.openDraft?.content.pageVersionIds).toEqual(["pv_2"]);
    expect(a.liveContent?.pageVersionIds).toEqual(["pv_1"]);
  });
});

describe("FactLinkSet", () => {
  it("rejects self links, duplicate links and part-of links without a position", () => {
    expect(() => FactLinkSet.createApproved("f", [{ type: "related", targetFactId: "f" }], curatorRef, T0)).toThrow(InvariantViolation);
    expect(() =>
      FactLinkSet.createApproved("f", [{ type: "related", targetFactId: "g" }, { type: "related", targetFactId: "g" }], curatorRef, T0),
    ).toThrow(InvariantViolation);
    expect(() => FactLinkSet.createApproved("f", [{ type: "part_of", targetFactId: "g" }], curatorRef, T0)).toThrow(InvariantViolation);
  });
});

describe("LineageRules", () => {
  it("merge takes all links and drops links among the merged facts", () => {
    const links = LineageRules.mergedLinks(
      ["a", "b"],
      [
        [{ type: "related", targetFactId: "b" }, { type: "elaborates", targetFactId: "k" }],
        [{ type: "related", targetFactId: "x" }, { type: "elaborates", targetFactId: "k" }],
      ],
    );
    expect(links).toEqual([
      { type: "elaborates", targetFactId: "k" },
      { type: "related", targetFactId: "x" },
    ]);
  });

  it("re-points incoming links and drops resulting self links", () => {
    const out = LineageRules.repointLinks("x", [{ type: "related", targetFactId: "a" }, { type: "related", targetFactId: "b" }], new Map([["a", "x"], ["b", "c"]]));
    expect(out).toEqual([{ type: "related", targetFactId: "c" }]);
  });

  it("checks that a split assigns every anchor and link exactly once", () => {
    const links = [{ type: "related" as const, targetFactId: "z" }];
    expect(() =>
      LineageRules.assertSplitAssignment(["a1", "a2"], links, [
        { anchorIds: ["a1"], links },
        { anchorIds: ["a2"], links: [] },
      ]),
    ).not.toThrow();
    expect(() =>
      LineageRules.assertSplitAssignment(["a1", "a2"], links, [
        { anchorIds: ["a1", "a2"], links },
        { anchorIds: [], links: [] },
      ]),
    ).toThrow(InvariantViolation);
    expect(() =>
      LineageRules.assertSplitAssignment(["a1", "a2"], links, [
        { anchorIds: ["a1"], links: [] },
        { anchorIds: ["a2"], links: [] },
      ]),
    ).toThrow(InvariantViolation);
  });
});

describe("link loops (R23)", () => {
  it("refuses a loop of elaborates or part-of links, allows related", () => {
    const graph = new Map<string, FactLink[]>([
      ["b", [{ type: "elaborates", targetFactId: "c" }]],
      ["c", [{ type: "elaborates", targetFactId: "a" }, { type: "related", targetFactId: "a" }]],
    ]);
    expect(() => assertNoLinkLoop("a", [{ type: "elaborates", targetFactId: "b" }], graph)).toThrow(InvariantViolation);
    expect(() => assertNoLinkLoop("a", [{ type: "part_of", targetFactId: "b", position: 1 }], graph)).not.toThrow();
    expect(() => assertNoLinkLoop("a", [{ type: "related", targetFactId: "c" }], graph)).not.toThrow();
  });
});
