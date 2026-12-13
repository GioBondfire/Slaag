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
  /** Failed render attempts (fetching, checking, rendering or storing the file). */
  renderAttempts: number;
  /** The last render failure, while the upload waits for a retry; null once rendered. */
  renderFailure: RenderFailure | null;
}

/**
 * Rendering fails before any page version exists (page versions are made from the rendered
 * images), so the failure is recorded on the upload. `retryable` is false for a file whose bytes
 * changed in Drive (R25): a correction is a new file, so retrying cannot help.
 */
export interface RenderFailure {
  reason: string;
  retryable: boolean;
  at: Date;
  /** An automatic retry is due at this time (RetryPolicy's delay); none when it waits for a curator. */
  retryAt?: Date;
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
  static register(id: string, s: Omit<UploadState, "id" | "pageVersionIds" | "rendered" | "renderAttempts" | "renderFailure">): Upload {
    invariant(s.sourceFileId.length > 0 && /^[0-9a-f]{64}$/.test(s.checksum), "error.upload.file_ref");
    for (const r of s.pageRanges) invariant(r.from >= 1 && r.to >= r.from, "error.upload.page_range", r);
    const u = new Upload({ id, ...s, pageVersionIds: [], rendered: false, renderAttempts: 0, renderFailure: null }, 0);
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
  get renderAttempts() {
    return this.state.renderAttempts;
  }
  get renderFailure(): Readonly<RenderFailure> | null {
    return this.state.renderFailure;
  }
  markRendered(pageVersionIds: string[]): void {
    invariant(!this.state.rendered, "error.upload.already_rendered");
    this.state.pageVersionIds = pageVersionIds;
    this.state.rendered = true;
    this.state.renderFailure = null;
  }

  /** A render attempt failed; the upload waits for an automatic or manual retry. */
  failRender(reason: string, retryable: boolean, at: Date): void {
    invariant(!this.state.rendered, "error.upload.already_rendered");
    this.state.renderAttempts += 1;
    this.state.renderFailure = { reason, retryable, at };
  }

  /** Schedules the automatic retry of a failed render (the delay comes from RetryPolicy). */
  scheduleRenderRetry(at: Date): void {
    invariant(this.state.renderFailure?.retryable === true, "error.upload.render_not_retryable");
    this.state.renderFailure = { ...this.state.renderFailure, retryAt: at };
  }

  /** Failed with an automatic retry whose time has come. */
  renderRetryDue(now: Date): boolean {
    const at = this.state.rendered ? undefined : this.state.renderFailure?.retryAt;
    return at !== undefined && at.getTime() <= now.getTime();
  }

  /** Clears the failure so the render can run again (automatic or by hand). */
  prepareRenderRetry(): void {
    invariant(!this.state.rendered && this.state.renderFailure, "error.upload.render_not_failed");
    invariant(this.state.renderFailure.retryable, "error.upload.render_not_retryable");
    this.state.renderFailure = null;
  }
}
