import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import type { EditionLabel } from "./textbook.js";

export interface PageState {
  /** `${sourceDocumentId}|${editionLabel ?? "main"}|${pageNumber}` */
  id: string;
  sourceDocumentId: string;
  editionLabel: EditionLabel;
  pageNumber: number;
  versionIds: string[];
  currentVersionId: string | null;
}

/**
 * Identified by (source document, edition label, printed page number). At most one current page
 * version; a newer version supersedes the old one.
 */
export class Page extends AggregateRoot<PageState> {
  static restore(s: PageState, r: number): Page {
    return new Page(s, r);
  }
  static pageId(sourceDocumentId: string, editionLabel: EditionLabel, pageNumber: number): string {
    return `${sourceDocumentId}|${editionLabel ?? "main"}|${pageNumber}`;
  }
  static create(sourceDocumentId: string, editionLabel: EditionLabel, pageNumber: number): Page {
    return new Page(
      { id: Page.pageId(sourceDocumentId, editionLabel, pageNumber), sourceDocumentId, editionLabel, pageNumber, versionIds: [], currentVersionId: null },
      0,
    );
  }
  get currentVersionId() {
    return this.state.currentVersionId;
  }
  get pageNumber() {
    return this.state.pageNumber;
  }
  /** Adds a new current version; returns the version it supersedes, if any. */
  addVersion(pageVersionId: string): string | null {
    if (this.state.currentVersionId === pageVersionId) return null;
    const previous = this.state.currentVersionId;
    this.state.versionIds.push(pageVersionId);
    this.state.currentVersionId = pageVersionId;
    return previous;
  }
}
