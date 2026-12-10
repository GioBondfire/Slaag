import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import type { Urgency } from "../questions/generation-run.js";
import { contentEvent } from "../events.js";
import type { EditionLabel } from "./textbook.js";

export interface UploadState {
  id: string;
  sourceDocumentId: string;
  sourceFileId: string;
  /** SHA-256 of the file's bytes, hex (R25). */
  checksum: string;
  grade: number | null;
  section: string | null;
  pageRanges: { from: number; to: number }[];
  editionLabel: EditionLabel;
  uploadedBy: ActorRef;
  uploadedAt: Date;
  urgency: Urgency;
  /** Page versions rendered from it (in file order). */
  pageVersionIds: string[];
  rendered: boolean;
}

/**
 * One registered source file with its tags (AC-C3). Identified by the Drive file ID and the SHA-256
 * checksum of its bytes; idempotent on both (R25). A registered file is never replaced: a
 * correction is a new file.
 */
export class Upload extends AggregateRoot<UploadState> {
  static restore(s: UploadState, r: number): Upload {
    return new Upload(s, r);
  }
  static register(id: string, s: Omit<UploadState, "id" | "pageVersionIds" | "rendered">): Upload {
    invariant(s.sourceFileId.length > 0 && /^[0-9a-f]{64}$/.test(s.checksum), "error.upload.file_ref");
    for (const r of s.pageRanges) invariant(r.from >= 1 && r.to >= r.from, "error.upload.page_range", r);
    const u = new Upload({ id, ...s, pageVersionIds: [], rendered: false }, 0);
    u.raise(contentEvent("UploadRegistered", s.uploadedAt, { uploadId: id, sourceDocumentId: s.sourceDocumentId }));
    return u;
  }
  get sourceDocumentId() {
    return this.state.sourceDocumentId;
  }
  get sourceFileId() {
    return this.state.sourceFileId;
  }
  get checksum() {
    return this.state.checksum;
  }
  get editionLabel() {
    return this.state.editionLabel;
  }
  get urgency() {
    return this.state.urgency;
  }
  get rendered() {
    return this.state.rendered;
  }
  get pageVersionIds(): readonly string[] {
    return this.state.pageVersionIds;
  }
  markRendered(pageVersionIds: string[]): void {
    invariant(!this.state.rendered, "error.upload.already_rendered");
    this.state.pageVersionIds = pageVersionIds;
    this.state.rendered = true;
  }
}
