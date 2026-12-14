import type { MicroUsd } from "../../../shared/kernel/money.js";
import type { ImportanceTier } from "../../domain/facts/importance.js";
import type { LinkType } from "../../domain/facts/fact-link-set.js";
import type { ExhibitType, FactType, ImportanceSignal, PositionType } from "../../domain/facts/value-objects/index.js";
import type { AiTaskKind } from "../../domain/ai-work/ai-routing-table.js";
import type { AiRoute } from "../../domain/ai-work/provenance.js";
import type { ShortlistEntry } from "../../domain/ingestion/reconciliation-order.js";
import type { AnswerKey } from "../../domain/questions/mechanical-rubric.js";
import type { LayoutBlock } from "../../domain/sources/page-version.js";
import type { QualityReport } from "../../domain/sources/page-quality-policy.js";
import type { QuestionBody } from "../../domain/catalogue/live-question.js";
import type { Difficulty, QuestionType } from "../../domain/questions/question-types.js";
import type { WrittenRubricV1 } from "../../domain/questions/rubric-v1.js";

type Region = { x: number; y: number; width: number; height: number };
/** A source file: the Drive file ID and, for uploads, the SHA-256 the bytes must match (R25). */
export type FileRef = { sourceFileId: string; checksum: string | null };

/**
 * Input and output of every AI task kind, in Content's own terms. The adapter validates the
 * provider's output against one schema per task kind (adapters/outbound/content-ai/task-schemas)
 * and translates it into these types; provider payloads never cross this port.
 */
export interface ContentAiTasks {
  index_proposal: {
    input: { sourceDocumentId: string; tableOfContents: FileRef; language: string; standardNodes: { standardId: string; nodeId: string; title: string }[] };
    output: {
      nodes: { key: string; parentKey: string | null; level: "term" | "topic" | "subtopic"; title: string; pageFrom: number | null; pageTo: number | null; standardRefs: { standardId: string; nodeId: string }[] }[];
    };
  };
  page_reading: {
    input: { pageVersionId: string; file: FileRef; fileIndex: number; spreadHalf: "left" | "right" | null; imageRef: string | null; language: string };
    output: {
      printedPageNumber: number | null;
      blocks: LayoutBlock[];
      quality: QualityReport;
      exhibits: { type: ExhibitType; caption: string; region: Region }[];
    };
  };
  candidate_extraction: {
    input: {
      pageVersionId: string;
      language: string;
      page: { pageNumber: number | null; blocks: LayoutBlock[] };
      neighbours: { pageVersionId: string; pageNumber: number | null; blocks: LayoutBlock[] }[];
    };
    output: {
      candidates: {
        key: string;
        statement: string;
        paraphrases: string[];
        factType: FactType;
        keyTerms: string[];
        verbatim: string;
        positionType: PositionType;
        signal: ImportanceSignal;
        importance: { tier: ImportanceTier; weight: number };
        region: Region;
        /** Set when the fact runs onto the next page. */
        continuesOnNextPage: Region | null;
        links: { type: LinkType; targetKey: string; position: number | null }[];
      }[];
    };
  };
  match_judgement: {
    input: { pageVersionId: string; candidates: { candidateId: string; statement: string; keyTerms: string[]; shortlist: ShortlistEntry[] }[] };
    output: {
      judgements: {
        candidateId: string;
        verdict: "new" | "same" | "same_with_core_change";
        factId: string | null;
        anchorId: string | null;
        coreChange: { statement: string; paraphrases: string[]; keyTerms: string[] } | null;
        reasoning: string;
      }[];
    };
  };
  question_generation: {
    input: {
      unitKey: string;
      language: string;
      facts: { factId: string; anchorId: string; statement: string; paraphrases: string[]; factType: FactType; keyTerms: string[]; verbatim: string | null }[];
      count: number;
      types: QuestionType[];
      basis: "paraphrase" | "verbatim";
      /** Existing questions on these facts, rejected ones included: "avoid these". */
      avoid: string[];
    };
    output: {
      questions: {
        type: QuestionType;
        difficulty: Difficulty;
        factIds: string[];
        body: QuestionBody;
        /** Mechanical types: the answer key the rubric is derived from. */
        answerKey: AnswerKey | null;
        /** Written types (and true/false corrections): the generated rubric. */
        writtenRubric: WrittenRubricV1 | null;
        modelAnswer: { text: string; citedFactIds: string[] };
      }[];
    };
  };
  model_answer_check: {
    input: { items: { key: string; modelAnswer: string; facts: { factId: string; statement: string }[] }[] };
    output: { results: { key: string; onlyFromFacts: boolean; reason: string | null }[] };
  };
  duplicate_question_check: {
    input: { factId: string; newQuestions: { key: string; prompt: string }[]; existing: { questionId: string; prompt: string }[] };
    output: { duplicates: { key: string; similarTo: string }[] };
  };
  standard_extraction: {
    input: { sourceDocumentId: string; file: FileRef; standardId: string; language: string; levelNames: string[]; existingNodes: { nodeId: string; level: number; title: string }[] };
    output: {
      nodes: { key: string; parentKey: string | null; level: number; title: string; description: string; contentItems: string[]; matchNodeId: string | null }[];
    };
  };
  standard_node_match: {
    input: { language: string; candidates: { key: string; title: string; level: number }[]; existingNodes: { nodeId: string; level: number; title: string }[] };
    output: { matches: { key: string; nodeId: string | null }[] };
  };
  ai_review: {
    input: { itemKind: "fact_candidate" | "fact_core" | "anchor" | "link_set" | "question"; item: unknown; pageImageRef: string | null; facts: { factId: string; statement: string }[] };
    output: { verdict: "confident" | "doubtful"; reasons: string[] };
  };
  regeneration: {
    input: { target: "candidate" | "fact" | "question"; parts: string[]; feedback: string; current: unknown; facts: { factId: string; statement: string }[]; language: string };
    output: {
      core: { statement: string; paraphrases: string[]; keyTerms: string[] } | null;
      question: { body: QuestionBody; modelAnswer: { text: string; citedFactIds: string[] }; writtenRubric: WrittenRubricV1 | null; answerKey: AnswerKey | null } | null;
    };
  };
}

export type TaskInput<K extends AiTaskKind> = ContentAiTasks[K]["input"];
export type TaskOutput<K extends AiTaskKind> = ContentAiTasks[K]["output"];

export interface ContentAiTask<K extends AiTaskKind = AiTaskKind> {
  /** Content's AiTask ID; the adapter keys everything on it (submit is idempotent per ID). */
  taskId: string;
  kind: K;
  input: TaskInput<K>;
}

export type Urgency = "batch" | "real_time";

export interface Submission {
  taskId: string;
  route: AiRoute;
  /** Present when the routing table's shadow route sampled this task. */
  shadow: { taskId: string; route: AiRoute } | null;
}

export type CollectedOutcome =
  | { status: "done"; output: unknown; costMicroUsd: MicroUsd }
  | { status: "failed"; reason: string; failure: "transient_ai" | "charged_ai"; costMicroUsd: MicroUsd; providerMessage?: string };

export interface CollectedResult {
  taskId: string;
  kind: AiTaskKind;
  route: AiRoute;
  routeRole: "champion" | "shadow";
  outcome: CollectedOutcome;
}

/**
 * A provider that has stopped taking work because it cannot be paid for (credit ran out, key
 * refused). Its tasks are held, not failed: nothing is lost, the pipeline simply waits. Work
 * goes on only after a person resumes the provider.
 */
export interface AiProviderHold {
  provider: string;
  reason: "out_of_credit" | "key_refused";
  /** The provider's own message, for the person deciding to resume. */
  message: string;
  since: Date;
  /** Tasks waiting on this provider (held or queued for a batch). */
  waitingTasks: number;
}

/**
 * ContentAI: provider-neutral. `submit` routes each task kind to its configured route and picks
 * batch or real time from urgency; `collect` returns finished results in any order, at least once,
 * until they are acknowledged. Output in a `done` outcome is already validated against the task kind's
 * schema (an invalid output arrives as a `charged_ai` failure).
 */
export interface ContentAI {
  submit<K extends AiTaskKind>(task: ContentAiTask<K>, urgency: Urgency): Promise<Submission>;
  collect(limit?: number): Promise<CollectedResult[]>;
  acknowledge(taskIds: readonly string[]): Promise<void>;
  /** Estimated cost of running these tasks again (for manual retries, shown before confirming). */
  estimateCost(kind: AiTaskKind, count: number, urgency: Urgency): Promise<MicroUsd>;
  /** Providers currently holding work (out of credit, key refused). Empty when all is well. */
  holds(): Promise<AiProviderHold[]>;
  /** Lifts a provider's hold: its held tasks are sent at the next collect. Unknown or unheld: no-op. */
  resume(provider: string): Promise<void>;
}
