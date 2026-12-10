import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { OPENNESS, type Openness } from "./openness.js";

export type SourceDocumentType = "textbook" | "standard_document";

export interface SourceDocumentState {
  id: string;
  type: SourceDocumentType;
  title: string;
  /** Required for textbooks; null for standard documents. */
  seriesId: string | null;
  /** Informational: a textbook spans editions. */
  edition: string | null;
  isbn: string | null;
  grade: number | null;
  subject: string;
  /** Language code, e.g. "af". Fixed once content exists. */
  language: string;
  coverRef: string | null;
  openness: Openness;
  /** For standard documents: the standard they build up. */
  standardId: string | null;
  /** Set once any page has been read or a fact anchored: language is then fixed. */
  hasContent: boolean;
  /** Table-of-contents file (source file ID + revision) for the AI index proposal. */
  tableOfContents: { sourceFileId: string; revision: string } | null;
}

/** A textbook or standard document (AC-C1, C32). */
export class SourceDocument extends AggregateRoot<SourceDocumentState> {
  static restore(s: SourceDocumentState, r: number): SourceDocument {
    return new SourceDocument(s, r);
  }

  static register(
    id: string,
    s: Omit<SourceDocumentState, "id" | "hasContent" | "tableOfContents" | "standardId" | "coverRef" | "edition" | "isbn"> &
      Partial<Pick<SourceDocumentState, "standardId" | "coverRef" | "edition" | "isbn">>,
  ): SourceDocument {
    invariant(s.title.trim().length > 0, "error.source.title_empty");
    invariant(s.language.trim().length > 0, "error.source.language_empty");
    invariant(OPENNESS.includes(s.openness), "error.source.openness");
    if (s.type === "textbook") {
      invariant(s.seriesId, "error.source.textbook_needs_series");
      invariant(s.grade !== null && s.grade >= 1 && s.grade <= 12, "error.source.grade");
    } else {
      invariant(s.standardId, "error.source.standard_document_needs_standard");
    }
    return new SourceDocument(
      {
        id,
        ...s,
        edition: s.edition ?? null,
        isbn: s.isbn ?? null,
        coverRef: s.coverRef ?? null,
        standardId: s.standardId ?? null,
        hasContent: false,
        tableOfContents: null,
      },
      0,
    );
  }

  get type() {
    return this.state.type;
  }
  get language() {
    return this.state.language;
  }
  get subject() {
    return this.state.subject;
  }
  get grade() {
    return this.state.grade;
  }
  get openness() {
    return this.state.openness;
  }
  get isOpen() {
    return this.state.openness === "open";
  }
  get seriesId() {
    return this.state.seriesId;
  }
  get standardId() {
    return this.state.standardId;
  }

  setOpenness(openness: Openness): void {
    invariant(OPENNESS.includes(openness), "error.source.openness");
    this.state.openness = openness;
  }

  edit(change: Partial<Pick<SourceDocumentState, "title" | "edition" | "isbn" | "coverRef" | "seriesId" | "grade" | "language">>): void {
    if (change.language !== undefined && change.language !== this.state.language) {
      invariant(!this.state.hasContent, "error.source.language_fixed");
    }
    if (this.state.type === "textbook" && change.seriesId !== undefined) invariant(change.seriesId, "error.source.textbook_needs_series");
    Object.assign(this.state, change);
  }

  markHasContent(): void {
    this.state.hasContent = true;
  }

  setTableOfContents(sourceFileId: string, revision: string): void {
    invariant(this.state.type === "textbook", "error.source.toc_only_for_textbooks");
    this.state.tableOfContents = { sourceFileId, revision };
  }
}
