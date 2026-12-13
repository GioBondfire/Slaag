import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { contentEvent } from "../events.js";
import type { Provenance } from "../ai-work/provenance.js";
import type { PageRegion } from "../facts/value-objects/index.js";
import type { QualityReport, QualityResult } from "./page-quality-policy.js";
import { PageQualityPolicy } from "./page-quality-policy.js";
import type { EditionLabel } from "./textbook.js";

/**
 * Pipeline states (ARCHITECTURE.md › ingestion pipeline). Placement is tracked separately
 * (`placement`), because a page may be placed before or after extraction (CONTENT-IMPLEMENTATION.md).
 */
export const PIPELINE_STATES = [
  "registered",
  "rendered",
  "reading",
  "read",
  "extracting",
  "extracted",
  "reconciled",
  "in_review",
  "resolved",
] as const;
export type ForwardState = (typeof PIPELINE_STATES)[number];
export type PipelineState = ForwardState | "flagged_for_rephoto" | "failed" | "superseded";

export type PipelineStep = "render" | "read" | "extract" | "match";
/** Free: no AI cost. Transient: usually uncharged AI failure. Charged: bad AI output. */
export type FailureKind = "free" | "transient_ai" | "charged_ai";

const STEP_STARTS_FROM: Record<PipelineStep, ForwardState> = {
  render: "registered",
  read: "rendered",
  extract: "read",
  match: "extracted",
};

export const LAYOUT_BLOCK_KINDS = [
  "heading",
  "margin_keyword_box",
  "body",
  "summary_box",
  "caption",
  "example_or_enrichment",
  "activity",
  "diagram",
] as const;
export type LayoutBlockKind = (typeof LAYOUT_BLOCK_KINDS)[number];

export interface LayoutBlock {
  kind: LayoutBlockKind;
  text: string;
  region: Omit<PageRegion, "pageVersionId" | "continuesOn">;
}

export interface Transcription {
  blocks: LayoutBlock[];
}

export interface PageFailure {
  step: PipelineStep;
  reason: string;
  kind: FailureKind;
  providerMessage?: string;
  at: Date;
  /** An automatic retry is due at this time (RetryPolicy's delay); none when it waits for a curator. */
  retryAt?: Date;
}

export interface PageVersionState {
  id: string;
  sourceDocumentId: string;
  uploadId: string;
  editionLabel: EditionLabel;
  /** Position in the upload's file, and which half of a photographed spread (if split). */
  fileIndex: number;
  spreadHalf: "left" | "right" | null;
  imageRef: string | null;
  printedPageNumber: number | null;
  pageId: string | null;
  state: PipelineState;
  failure: PageFailure | null;
  attempts: Partial<Record<PipelineStep, number>>;
  transcription: Transcription | null;
  quality: QualityResult | null;
  placement: { status: "pending" | "placed" | "unplaced"; nodeIds: string[] };
  provenance: Provenance[];
  candidateIds: string[];
  createdAt: Date;
}

/**
 * One upload of one page. Advances only forward through the pipeline states (or to Failed /
 * FlaggedForRephoto / Superseded); results for a superseded version are ignored.
 */
export class PageVersion extends AggregateRoot<PageVersionState> {
  static restore(s: PageVersionState, r: number): PageVersion {
    return new PageVersion(s, r);
  }

  static register(
    id: string,
    s: Pick<PageVersionState, "sourceDocumentId" | "uploadId" | "editionLabel" | "fileIndex" | "spreadHalf" | "printedPageNumber">,
    at: Date,
  ): PageVersion {
    return new PageVersion(
      {
        id,
        ...s,
        imageRef: null,
        pageId: null,
        state: "registered",
        failure: null,
        attempts: {},
        transcription: null,
        quality: null,
        placement: { status: "pending", nodeIds: [] },
        provenance: [],
        candidateIds: [],
        createdAt: at,
      },
      0,
    );
  }

  get pipelineState(): PipelineState {
    return this.state.state;
  }
  get sourceDocumentId() {
    return this.state.sourceDocumentId;
  }
  get uploadId() {
    return this.state.uploadId;
  }
  get editionLabel() {
    return this.state.editionLabel;
  }
  get printedPageNumber() {
    return this.state.printedPageNumber;
  }
  get pageId() {
    return this.state.pageId;
  }
  get imageRef() {
    return this.state.imageRef;
  }
  get transcription() {
    return this.state.transcription;
  }
  get failure() {
    return this.state.failure;
  }
  get placement() {
    return this.state.placement;
  }
  get candidateIds(): readonly string[] {
    return this.state.candidateIds;
  }
  attemptsOf(step: PipelineStep): number {
    return this.state.attempts[step] ?? 0;
  }

  /** Results (and new steps) apply only to versions that are not superseded. */
  get acceptsResults(): boolean {
    return this.state.state !== "superseded";
  }

  private advance(from: ForwardState, to: PipelineState): void {
    invariant(this.state.state === from, "error.page_version.wrong_state", { expected: from, actual: this.state.state, to });
    this.state.state = to;
  }

  markRendered(imageRef: string, at: Date): void {
    this.advance("registered", "rendered");
    this.state.imageRef = imageRef;
    this.raise(contentEvent("PageVersionRendered", at, { pageVersionId: this.id, sourceDocumentId: this.sourceDocumentId }));
  }

  /** Re-extraction (e.g. a better prompt): back to Read, through the same reconciliation path. */
  restartExtraction(): void {
    invariant(["extracted", "reconciled", "in_review", "resolved"].includes(this.state.state), "error.page_version.cannot_reextract", {
      state: this.state.state,
    });
    this.state.state = "read";
    this.state.candidateIds = [];
  }

  startStep(step: Exclude<PipelineStep, "render">): void {
    this.state.attempts[step] = this.attemptsOf(step) + 1;
    if (step === "read") this.advance("rendered", "reading");
    if (step === "extract") this.advance("read", "extracting");
  }

  /** Records reading: transcription, printed page number and quality → Read or FlaggedForRephoto. */
  recordReading(
    r: { transcription: Transcription; printedPageNumber: number | null; quality: QualityReport },
    provenance: Provenance,
    at: Date,
  ): QualityResult {
    this.advance("reading", "read");
    this.state.transcription = r.transcription;
    if (this.state.printedPageNumber === null) this.state.printedPageNumber = r.printedPageNumber;
    this.state.provenance.push(provenance);
    const quality = PageQualityPolicy.judge(r.quality);
    this.state.quality = quality;
    if (!quality.readable) {
      this.state.state = "flagged_for_rephoto";
      this.raise(contentEvent("PageFlaggedForRephoto", at, { pageVersionId: this.id, sourceDocumentId: this.sourceDocumentId, reasons: quality.reasons }));
    }
    this.raise(contentEvent("PageVersionRead", at, { pageVersionId: this.id, sourceDocumentId: this.sourceDocumentId, readable: quality.readable }));
    return quality;
  }

  /** A curator assigns the printed page number reading couldn't detect (AC-C4). */
  assignPageNumber(pageNumber: number): void {
    invariant(Number.isInteger(pageNumber) && pageNumber >= 0, "error.page_version.page_number");
    invariant(this.state.pageId === null, "error.page_version.page_number_already_assigned");
    this.state.printedPageNumber = pageNumber;
  }

  attachToPage(pageId: string): void {
    this.state.pageId = pageId;
  }

  recordExtraction(candidateIds: string[], provenance: Provenance, at: Date): void {
    this.advance("extracting", "extracted");
    this.state.candidateIds = candidateIds;
    this.state.provenance.push(provenance);
    this.raise(contentEvent("CandidatesExtracted", at, { pageVersionId: this.id, candidateIds }));
  }

  /** Match proposals recorded: Extracted → Reconciled → InReview (candidates enter Gate 1). */
  recordReconciliation(provenance: Provenance | null, at: Date): void {
    this.state.attempts.match = this.attemptsOf("match") + (provenance ? 1 : 0);
    this.advance("extracted", "reconciled");
    if (provenance) this.state.provenance.push(provenance);
    this.state.state = "in_review";
    this.raise(contentEvent("MatchProposalsRecorded", at, { pageVersionId: this.id, candidateIds: this.state.candidateIds }));
  }

  /** All of the page's candidates are resolved at Gate 1. */
  markResolved(): void {
    if (this.state.state === "in_review") this.state.state = "resolved";
  }

  /** Placement result from a confirmed index tree (independent of the pipeline state). */
  recordPlacement(nodeIds: string[]): void {
    this.state.placement = nodeIds.length > 0 ? { status: "placed", nodeIds } : { status: "unplaced", nodeIds: [] };
  }

  fail(step: PipelineStep, reason: string, kind: FailureKind, at: Date, providerMessage?: string): void {
    invariant(this.acceptsResults, "error.page_version.superseded");
    this.state.failure = { step, reason, kind, at, ...(providerMessage ? { providerMessage } : {}) };
    this.state.state = "failed";
    this.raise(contentEvent("PageVersionFailed", at, { pageVersionId: this.id, sourceDocumentId: this.sourceDocumentId, step, reason }));
  }

  /** Schedules the automatic retry of the failed step (the delay comes from RetryPolicy). */
  scheduleRetry(at: Date): void {
    invariant(this.state.state === "failed" && this.state.failure, "error.page_version.not_failed");
    this.state.failure = { ...this.state.failure, retryAt: at };
  }

  /** Failed with an automatic retry whose time has come. */
  retryDue(now: Date): boolean {
    const at = this.state.state === "failed" ? this.state.failure?.retryAt : undefined;
    return at !== undefined && at.getTime() <= now.getTime();
  }

  /** Back to the state the failed step starts from, so the step can run again (automatic or by hand). */
  prepareRetry(): PipelineStep {
    invariant(this.state.state === "failed" && this.state.failure, "error.page_version.not_failed");
    const step = this.state.failure.step;
    this.state.state = STEP_STARTS_FROM[step];
    this.state.failure = null;
    return step;
  }

  supersede(newPageVersionId: string, at: Date): void {
    if (this.state.state === "superseded") return;
    this.state.state = "superseded";
    this.raise(contentEvent("PageVersionSuperseded", at, { oldPageVersionId: this.id, newPageVersionId, sourceDocumentId: this.sourceDocumentId }));
  }

  /** Headings captured during reading, top to bottom, for splitting a page at mid-page headings. */
  headings(): { text: string; y: number }[] {
    return (this.state.transcription?.blocks ?? []).filter((b) => b.kind === "heading").map((b) => ({ text: b.text, y: b.region.y })).sort((a, b) => a.y - b.y);
  }
}
