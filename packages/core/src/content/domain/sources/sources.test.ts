import { describe, expect, it } from "vitest";
import { InvariantViolation } from "../../../shared/kernel/errors.js";
import { curatorRef, T0 } from "../../test-support/builders.js";
import { type IndexNode, IndexTree } from "./index-tree.js";
import { PageQualityPolicy } from "./page-quality-policy.js";
import { PageVersion } from "./page-version.js";
import { PlacementPolicy } from "./placement-policy.js";
import { SourceDocument } from "./source-document.js";

const prov = { taskKind: "page_reading", route: { provider: "fake", model: "m", promptVersion: "v1" }, routeRole: "champion" as const, costMicroUsd: 10, at: T0, attempt: 1 };
const node = (id: string, parentId: string | null, level: IndexNode["level"], from: number, to: number, title = id, order = 0): IndexNode => ({
  id,
  parentId,
  level,
  title,
  pageRange: { from, to },
  order,
  standardRefs: [],
});

describe("SourceDocument", () => {
  it("requires a series for textbooks and fixes the language once content exists", () => {
    expect(() => SourceDocument.register("s", { type: "textbook", title: "T", seriesId: null, grade: 5, subject: "NS", language: "af", openness: "closed" })).toThrow(InvariantViolation);
    const s = SourceDocument.register("s", { type: "textbook", title: "T", seriesId: "ser", grade: 5, subject: "NS", language: "af", openness: "closed" });
    s.markHasContent();
    expect(() => s.edit({ language: "en" })).toThrow(InvariantViolation);
  });
});

describe("PageVersion pipeline", () => {
  const pv = () => PageVersion.register("pv", { sourceDocumentId: "src", uploadId: "up", editionLabel: null, fileIndex: 0, spreadHalf: null, printedPageNumber: null }, T0);

  it("advances forward only", () => {
    const p = pv();
    expect(() => p.startStep("extract")).toThrow(InvariantViolation);
    p.markRendered("img", T0);
    p.startStep("read");
    p.recordReading({ transcription: { blocks: [] }, printedPageNumber: 12, quality: { legibility: 0.9, issues: [] } }, prov, T0);
    expect(p.pipelineState).toBe("read");
    expect(p.printedPageNumber).toBe(12);
    p.startStep("extract");
    p.recordExtraction(["c1"], prov, T0);
    p.recordReconciliation(prov, T0);
    expect(p.pipelineState).toBe("in_review");
  });

  it("flags poor pages for re-photographing", () => {
    const p = pv();
    p.markRendered("img", T0);
    p.startStep("read");
    const q = p.recordReading({ transcription: { blocks: [] }, printedPageNumber: 3, quality: { legibility: 0.9, issues: [{ kind: "blur", severe: true }] } }, prov, T0);
    expect(q).toEqual({ readable: false, reasons: ["blur"] });
    expect(p.pipelineState).toBe("flagged_for_rephoto");
  });

  it("a failed step can be prepared for retry from where it started", () => {
    const p = pv();
    p.markRendered("img", T0);
    p.startStep("read");
    p.fail("read", "invalid_schema", "charged_ai", T0);
    expect(p.prepareRetry()).toBe("read");
    expect(p.pipelineState).toBe("rendered");
  });

  it("superseded versions accept no results", () => {
    const p = pv();
    p.supersede("pv2", T0);
    expect(p.acceptsResults).toBe(false);
  });

  it("judges quality by severe issues and legibility", () => {
    expect(PageQualityPolicy.judge({ legibility: 0.5, issues: [{ kind: "glare", severe: false }] })).toEqual({ readable: false, reasons: ["low_legibility"] });
  });
});

describe("IndexTree", () => {
  it("rejects overlapping sibling ranges but allows a shared boundary page", () => {
    const t = IndexTree.empty("src");
    expect(() => t.confirm([node("t1", null, "term", 1, 50), node("a", "t1", "topic", 1, 20), node("b", "t1", "topic", 15, 30)], curatorRef, T0)).toThrow(InvariantViolation);
    t.confirm([node("t1", null, "term", 1, 50), node("a", "t1", "topic", 1, 20), node("b", "t1", "topic", 20, 30)], curatorRef, T0);
    expect(t.revision).toBe(1);
    expect(t.pullEvents().map((e) => e.type)).toEqual(["IndexTreeConfirmed"]);
  });
});

describe("PlacementPolicy", () => {
  const tree = () => {
    const t = IndexTree.empty("src");
    t.confirm(
      [
        node("t1", null, "term", 1, 50),
        node("plants", "t1", "topic", 10, 14, "Plante", 1),
        node("animals", "t1", "topic", 14, 20, "Diere", 2),
      ],
      curatorRef,
      T0,
    );
    return t;
  };

  it("places by page range; outside every range is unplaced", () => {
    expect(PlacementPolicy.placeAnchor(tree(), { startPageNumber: 11, regionY: 0.5 }, [])).toEqual({ placed: true, nodeId: "plants" });
    expect(PlacementPolicy.placeAnchor(tree(), { startPageNumber: 70, regionY: 0.5 }, [])).toEqual({ placed: false, reason: "outside_every_range" });
  });

  it("splits a shared page at the mid-page heading", () => {
    const headings = [{ text: "Diere", y: 0.5 }];
    expect(PlacementPolicy.placeAnchor(tree(), { startPageNumber: 14, regionY: 0.7 }, headings)).toEqual({ placed: true, nodeId: "animals" });
    expect(PlacementPolicy.placeAnchor(tree(), { startPageNumber: 14, regionY: 0.2 }, headings)).toEqual({ placed: true, nodeId: "plants" });
    expect(PlacementPolicy.placeAnchor(tree(), { startPageNumber: 14, regionY: 0.2 }, [])).toEqual({ placed: false, reason: "ambiguous" });
  });
});
