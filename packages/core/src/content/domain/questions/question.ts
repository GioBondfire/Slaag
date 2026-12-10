import type { ActorRef } from "../../../shared/kernel/actor.js";
import { invariant } from "../../../shared/kernel/errors.js";
import type { ModelAnswer, QuestionBody } from "../../public/catalogue-contract/live-question.js";
import { DIFFICULTIES, type Difficulty, QUESTION_TYPES, type QuestionType } from "../../public/catalogue-contract/question-types.js";
import { RULE_KIND_BY_TYPE, RubricV1 } from "../../public/catalogue-contract/rubric-v1.js";
import { VersionedAggregate } from "../review/versioned-aggregate.js";
import { VersionedItem, type VersionedItemState } from "../review/versioned-item.js";
import type { Basis } from "./basis-policy.js";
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
   * After a merge or split: re-points the question's facts (and model-answer citations) to the new
   * fact(s) as a new draft for Gate 2 (RepointQuestionsAfterLineage). `retarget` maps an old FactId
   * to the new FactId this question should use.
   */
  repointFacts(retarget: ReadonlyMap<string, string>, by: ActorRef, at: Date): number | null {
    const c = this.currentContent;
    if (!c.factIds.some((f) => retarget.has(f))) return null;
    const map = (ids: string[]) => [...new Set(ids.map((f) => retarget.get(f) ?? f))];
    const rubric = structuredClone(c.rubric);
    const written = rubric.rule.kind === "written" ? rubric.rule.written : rubric.rule.kind === "true_false" ? rubric.rule.correction : undefined;
    if (written) for (const k of written.keyPoints) k.factIds = map(k.factIds);
    return this.propose(
      { ...c, factIds: map(c.factIds), modelAnswer: { ...c.modelAnswer, citedFactIds: map(c.modelAnswer.citedFactIds) }, rubric },
      by,
      at,
    );
  }

  protected override approvalEventExtras(): { generationRunId?: string } {
    return this.state.generationRunId ? { generationRunId: this.state.generationRunId } : {};
  }

  protected validate(content: QuestionContent): void {
    assertQuestionContent(content);
  }
}
