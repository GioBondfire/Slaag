import { describe, expect, it } from "vitest";
import { InvariantViolation } from "../../../shared/kernel/errors.js";
import { curatorRef, T0 } from "../../test-support/builders.js";
import { VersionedItem } from "./versioned-item.js";

const item = () => new VersionedItem<string>(VersionedItem.empty<string>());

describe("VersionedItem", () => {
  it("approving a draft makes it live and supersedes the previous live version", () => {
    const i = item();
    i.approve(i.propose("v1", curatorRef, T0), curatorRef, T0, { approval: "curator" });
    const v2 = i.propose("v2", curatorRef, T0);
    expect(i.liveVersion?.content).toBe("v1"); // a draft never takes the live version offline
    i.approve(v2, curatorRef, T0, { approval: "curator", editImpact: "minor" });
    expect(i.liveVersion?.content).toBe("v2");
    expect(i.version(1).state).toBe("superseded");
    expect(i.version(2).editImpact).toBe("minor");
  });

  it("allows one draft at a time: a further edit joins the open draft", () => {
    const i = item();
    const a = i.propose("a", curatorRef, T0);
    const b = i.propose("b", curatorRef, T0);
    expect(a).toBe(b);
    expect(i.versions).toHaveLength(1);
    expect(i.openDraft?.content).toBe("b");
  });

  it("refuses to approve a draft based on a version that is no longer live (rebase)", () => {
    const i = item();
    i.approve(i.propose("v1", curatorRef, T0), curatorRef, T0, { approval: "curator" });
    const draft = i.propose("v2", curatorRef, T0);
    // Simulate another approval landing first by rewriting basedOn.
    i.version(draft).basedOn = 0;
    expect(() => i.approve(draft, curatorRef, T0, { approval: "curator" })).toThrow(InvariantViolation);
  });

  it("reviewers may approve their own edits made while reviewing", () => {
    const i = item();
    const n = i.propose("draft", curatorRef, T0);
    i.submit(n, curatorRef, T0);
    i.approve(n, curatorRef, T0, { approval: "curator", edits: "edited while reviewing" });
    expect(i.liveVersion?.content).toBe("edited while reviewing");
  });

  it("holds, releases and retires; availability follows", () => {
    const i = item();
    i.approve(i.propose("v1", curatorRef, T0), curatorRef, T0, { approval: "curator" });
    expect(i.isAvailable).toBe(true);
    expect(i.hold("problem_reports", curatorRef, T0)).toBe(true);
    expect(i.hold("problem_reports", curatorRef, T0)).toBe(false);
    expect(i.isAvailable).toBe(false);
    expect(i.release("problem_reports", curatorRef, T0)).toBe(true);
    expect(i.isAvailable).toBe(true);
    i.retire(curatorRef, T0, "obsolete");
    expect(i.isAvailable).toBe(false);
    expect(() => i.propose("x", curatorRef, T0)).toThrow(InvariantViolation);
  });

  it("logs every transition", () => {
    const i = item();
    const n = i.propose("v1", curatorRef, T0);
    i.submit(n, curatorRef, T0);
    i.approve(n, curatorRef, T0, { approval: "ai_review" });
    expect(i.state.transitions.map((t) => `${t.from}->${t.to}`)).toEqual(["none->draft", "draft->in_review", "in_review->approved"]);
  });
});
