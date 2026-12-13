import type { ActorRef } from "../../../shared/kernel/actor.js";
import { invariant } from "../../../shared/kernel/errors.js";
import type { ModelAnswer, QuestionBody } from "../catalogue/live-question.js";
import { DIFFICULTIES, type Difficulty, QUESTION_TYPES, type QuestionType } from "./question-types.js";
import { RULE_KIND_BY_TYPE, RubricV1 } from "./rubric-v1.js";
import { VersionedAggregate } from "../review/versioned-aggregate.js";
import { VersionedItem, type VersionedItemState } from "../review/versioned-item.js";
import type { Basis } from "./basis-policy.js";
import type { EditImpact } from "../review/edit-impact.js";
import { assertModelAnswer } from "./model-answer.js";

/** Question, model answer and rubric are versioned together (AC-C15c). */
export interface QuestionContent {
  type: QuestionType;
  difficulty: Difficulty;
  factIds: string[];
  /** The anchors it was written from; all in the question's source document (AC-C31). */
  anchorIds: string[];
  basis: Basis;
  body: QuestionBody;
  modelAnswer: ModelAnswer;
  rubric: RubricV1;
  exhibitId: string | null;
}

export interface QuestionState {
  id: string;
  sourceDocumentId: string;
  generationRunId: string | null;
  item: VersionedItemState<QuestionContent>;
}

export function assertQuestionContent(c: QuestionContent): void {
  invariant(c.type in QUESTION_TYPES, "error.question.type", { type: c.type });
  invariant(DIFFICULTIES.includes(c.difficulty), "error.question.difficulty");
  invariant(c.factIds.length >= 1, "error.question.no_facts");
  invariant(c.anchorIds.length >= 1, "error.question.no_anchors");
  invariant(c.body.prompt.trim().length > 0, "error.question.prompt_empty");
  assertModelAnswer(c.modelAnswer, c.factIds);
  const parsed = RubricV1.safeParse(c.rubric);
  invariant(parsed.success, "error.question.rubric_invalid", { issues: parsed.success ? [] : parsed.error.issues.map((i) => i.message) });
  invariant(c.rubric.questionType === c.type, "error.question.rubric_type_mismatch");
  invariant(c.rubric.rule.kind === RULE_KIND_BY_TYPE[c.type], "error.question.rubric_kind_mismatch", {
    type: c.type,
    kind: c.rubric.rule.kind,
  });
  // R23: a rubric key point may only credit the question's own facts.
  const written = c.rubric.rule.kind === "written" ? c.rubric.rule.written : c.rubric.rule.kind === "true_false" ? c.rubric.rule.correction : undefined;
  for (const k of written?.keyPoints ?? []) {
    for (const f of k.factIds) invariant(c.factIds.includes(f), "error.question.key_point_fact_not_on_question", { factId: f });
  }
}

/**
 * Question = VersionedItem<QuestionContent>. Records the anchors it was written from; can't be
 * approved without a model answer and rubric; live only while its own version, its facts' cores
 * and its anchors are live (computed by the catalogue); ≥3 open problem reports → hold.
 */
export class Question extends VersionedAggregate<QuestionContent, QuestionState> {
  readonly itemKind = "question" as const;

  static restore(state: QuestionState, revision: number): Question {
    return new Question(state, revision);
  }

  static draft(
    id: string,
    sourceDocumentId: string,
    generationRunId: string | null,
    content: QuestionContent,
    by: ActorRef,
    at: Date,
  ): Question {
    assertQuestionContent(content);
    const q = new Question({ id, sourceDocumentId, generationRunId, item: VersionedItem.empty() }, 0);
    q.item.propose(content, by, at);
    return q;
  }

  get sourceDocumentId(): string {
    return this.state.sourceDocumentId;
  }
  get generationRunId(): string | null {
    return this.state.generationRunId;
  }

  /** Content of the open draft, else the live version. */
  get currentContent(): QuestionContent {
    const c = this.item.openDraft?.content ?? this.item.liveVersion?.content;
    invariant(c, "error.question.no_content");
    return c;
  }

  /** Every fact the question was ever about in its latest content. */
  get factIds(): string[] {
    return this.currentContent.factIds;
  }

  /**
   * After a merge or split (R6): a new version re-points the question's facts, model-answer
   * citations and rubric key points through `retarget`. Minor, with no other draft open: approved at
   * once (approval "derived"), so the question never stops being live. Material (or a draft already
   * open, see CONTENT-IMPLEMENTATION.md): the version is left as a draft for Gate 2 and the question
   * is held until it is approved. Returns null when the question uses none of the replaced facts.
   */
  followLineage(
    retarget: ReadonlyMap<string, string>,
    impact: EditImpact,
    by: ActorRef,
    at: Date,
    cause: string,
  ): { version: number; outcome: "approved" | "held_for_review" } | null {
    const c = this.currentContent;
    if (!c.factIds.some((f) => retarget.has(f))) return null;
    const map = (ids: string[]) => [...new Set(ids.map((f) => retarget.get(f) ?? f))];
    const rubric = structuredClone(c.rubric);
    const written = rubric.rule.kind === "written" ? rubric.rule.written : rubric.rule.kind === "true_false" ? rubric.rule.correction : undefined;
    if (written) for (const k of written.keyPoints) k.factIds = map(k.factIds);
    const minor = impact === "minor" && !this.item.openDraft;
    const version = this.propose({ ...c, factIds: map(c.factIds), modelAnswer: { ...c.modelAnswer, citedFactIds: map(c.modelAnswer.citedFactIds) }, rubric }, by, at);
    if (minor) {
      this.approve(version, by, at, { approval: "derived", editImpact: "minor" });
      return { version, outcome: "approved" };
    }
    this.hold("material_edit_awaiting_review", by, at, cause);
    return { version, outcome: "held_for_review" };
  }

  protected override approvalEventExtras(): { generationRunId?: string } {
    return this.state.generationRunId ? { generationRunId: this.state.generationRunId } : {};
  }

  protected validate(content: QuestionContent): void {
    assertQuestionContent(content);
  }
}
