import { describe, expect, it } from "vitest";
import { InvariantViolation } from "../../../shared/kernel/errors.js";
import { curatorRef, multipleChoiceQuestion, T0, writtenQuestion } from "../../test-support/builders.js";
import { BasisPolicy } from "./basis-policy.js";
import { GenerationDefaultsPolicy } from "./generation-defaults-policy.js";
import { GenerationRun } from "./generation-run.js";
import { MechanicalRubric } from "./mechanical-rubric.js";
import { Question } from "./question.js";

describe("Question", () => {
  it("validates model answer citations and rubric/type agreement", () => {
    expect(() => Question.draft("q", "src", null, writtenQuestion(["f1"], ["a1"]), curatorRef, T0)).not.toThrow();
    expect(() =>
      Question.draft("q", "src", null, { ...writtenQuestion(["f1"], ["a1"]), modelAnswer: { text: "x", citedFactIds: ["other"] } }, curatorRef, T0),
    ).toThrow(InvariantViolation);
    expect(() => Question.draft("q", "src", null, { ...writtenQuestion(["f1"], ["a1"]), type: "why" }, curatorRef, T0)).toThrow(InvariantViolation);
  });

  it("refuses rubric key points that credit a fact the question is not about (R23)", () => {
    const c = structuredClone(writtenQuestion(["f1"], ["a1"]));
    if (c.rubric.rule.kind !== "written") throw new Error("expected a written rubric");
    const [k] = c.rubric.rule.written.keyPoints;
    if (!k) throw new Error("expected a key point");
    k.factIds = ["other"];
    expect(() => Question.draft("q", "src", null, c, curatorRef, T0)).toThrow("error.question.key_point_fact_not_on_question");
  });

  it("after a material lineage change: a Gate 2 draft, question held (R6)", () => {
    const q = Question.draft("q", "src", null, writtenQuestion(["a"], ["an1"]), curatorRef, T0);
    q.approve(1, curatorRef, T0, { approval: "curator" });
    expect(q.followLineage(new Map([["a", "c"]]), "material", curatorRef, T0, "merge")).toEqual({ version: 2, outcome: "held_for_review" });
    expect(q.liveContent?.factIds).toEqual(["a"]);
    expect(q.item.isHeld).toBe(true);
    expect(q.item.openDraft?.content.factIds).toEqual(["c"]);
    expect(q.item.openDraft?.content.modelAnswer.citedFactIds).toEqual(["c"]);
    q.approve(2, curatorRef, T0, { approval: "curator" });
    expect(q.item.isHeld).toBe(false);
  });

  it("after a minor lineage change: approved at once, never offline (R6)", () => {
    const q = Question.draft("q", "src", null, writtenQuestion(["a"], ["an1"]), curatorRef, T0);
    q.approve(1, curatorRef, T0, { approval: "curator" });
    expect(q.followLineage(new Map([["a", "c"]]), "minor", curatorRef, T0, "merge")?.outcome).toBe("approved");
    expect(q.liveContent?.factIds).toEqual(["c"]);
    expect(q.item.isHeld).toBe(false);
  });

  it("VersionApproved carries the generation run", () => {
    const q = Question.draft("q", "src", "run1", multipleChoiceQuestion(["f"], ["a"]), curatorRef, T0);
    q.approve(1, curatorRef, T0, { approval: "review_batch" });
    expect(q.pullEvents()[0]?.payload).toMatchObject({ generationRunId: "run1", itemKind: "question" });
  });
});

describe("MechanicalRubric", () => {
  it("derives a choice rubric from the answer key", () => {
    const body = { prompt: "?", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }] };
    expect(MechanicalRubric.derive("multiple_choice", body, { kind: "choice", correctOptionIds: ["b"] }).rule).toEqual({ kind: "choice", correctOptionIds: ["b"] });
    expect(() => MechanicalRubric.derive("multiple_choice", body, { kind: "choice", correctOptionIds: ["z"] })).toThrow(InvariantViolation);
  });

  it("derives ordering partial credit as half the sequence, rounded up", () => {
    const items = ["s1", "s2", "s3", "s4", "s5"].map((id) => ({ id, text: id }));
    const r = MechanicalRubric.derive("ordering", { prompt: "?", orderItems: items }, { kind: "ordering", sequence: items.map((i) => i.id) });
    expect(r.rule).toMatchObject({ kind: "ordering", partialWhen: { minRunInOrder: 3 } });
  });

  it("defaults blanks to tolerant spelling", () => {
    const r = MechanicalRubric.derive("fill_in_blank", { prompt: "Plante maak ___" }, { kind: "blank", blanks: [{ acceptedAnswers: ["kos"] }] });
    expect(r.rule).toEqual({ kind: "blank", blanks: [{ acceptedAnswers: ["kos"], spelling: "tolerant" }] });
  });
});

describe("Generation policies", () => {
  it("defaults counts by tier and types by fact type (AC-C13)", () => {
    expect(GenerationDefaultsPolicy.defaultsFor("core", "definition")).toEqual({ count: 4, types: ["define_term", "matching", "fill_in_blank"] });
    expect(GenerationDefaultsPolicy.defaultsFor("supporting", "cause_and_effect").count).toBe(2);
    expect(GenerationDefaultsPolicy.defaultsFor("peripheral", "fact").count).toBe(0);
  });

  it("allows verbatim only for open sources (AC-C14)", () => {
    expect(BasisPolicy.effective("verbatim", false)).toBe("paraphrase");
    expect(BasisPolicy.effective("verbatim", true)).toBe("verbatim");
  });

  it("records each unit once and completes when all are recorded", () => {
    const unit = (key: string) => ({ key, sourceDocumentId: "src", factIds: ["f"], anchorIds: ["a"], count: 2, types: [], basis: "paraphrase" as const });
    const run = GenerationRun.start(
      "run",
      { startedBy: curatorRef, selection: { kind: "hand_picked", factIds: ["f"] }, mode: "generate_more", options: { countOverrides: {}, types: [], basis: "paraphrase" }, urgency: "batch", units: [unit("u1"), unit("u2")] },
      T0,
    );
    expect(run.recordUnit("u1", { created: 2 }, 100, "anthropic/m/v1")).toBe(true);
    expect(run.recordUnit("u1", { created: 2 }, 100, null)).toBe(false);
    expect(() => run.complete(T0)).toThrow(InvariantViolation);
    run.recordUnit("u2", { created: 1, droppedDuplicate: 1 }, 50, null);
    run.complete(T0);
    expect(run.perSource.src).toEqual({ created: 3, droppedDuplicate: 1, droppedInvalid: 0, droppedModelAnswer: 0 });
    expect(run.pullEvents().map((e) => e.type)).toEqual(["GenerationRunCompleted"]);
  });
});
