import type { ActorRef } from "../../../shared/kernel/actor.js";
import { invariant } from "../../../shared/kernel/errors.js";
import type { EditImpact } from "./edit-impact.js";
import type { Hold, HoldReason, Retirement } from "./hold.js";
import type { ApprovalKind, ReviewQueueName, Version } from "./version.js";

/** The kinds of versioned items Review & Versioning serves. */
export type ItemKind = "fact_core" | "anchor" | "link_set" | "question" | "exhibit_alternative";

/** One logged transition: who, when, from, to, reason (ARCHITECTURE.md › review and versioning). */
export interface Transition {
  at: Date;
  by: ActorRef;
  version: number | null;
  from: string;
  to: string;
  reason?: string;
}

export interface VersionedItemState<T> {
  versions: Version<T>[];
  holds: Hold[];
  retired: Retirement | null;
  transitions: Transition[];
}

/**
 * The generic shape of every versioned item: append-only versions, at most one open draft
 * (based on a specific approved version), the live version (latest approved), holds and
 * retirement. A draft never takes the live version offline; only a hold or retirement does.
 *
 * Operates on a plain state object owned by the aggregate that embeds it.
 */
export class VersionedItem<T> {
  constructor(readonly state: VersionedItemState<T>) {}

  static empty<T>(): VersionedItemState<T> {
    return { versions: [], holds: [], retired: null, transitions: [] };
  }

  get versions(): readonly Version<T>[] {
    return this.state.versions;
  }

  get liveVersion(): Version<T> | undefined {
    return this.state.versions.find((v) => v.state === "approved");
  }

  /** The open draft (draft or in review), if any. */
  get openDraft(): Version<T> | undefined {
    return this.state.versions.find((v) => v.state === "draft" || v.state === "in_review");
  }

  get holds(): readonly Hold[] {
    return this.state.holds;
  }

  get isRetired(): boolean {
    return this.state.retired !== null;
  }

  get isHeld(): boolean {
    return this.state.holds.length > 0;
  }

  /** Approved, not held, not retired. Dependency liveness is computed by the catalogue. */
  get isAvailable(): boolean {
    return this.liveVersion !== undefined && !this.isHeld && !this.isRetired;
  }

  version(n: number): Version<T> {
    const v = this.state.versions.find((x) => x.number === n);
    invariant(v, "error.version_not_found", { version: n });
    return v;
  }

  /**
   * Opens a draft based on the live version, or joins the open draft by replacing its
   * content (one draft at a time per item). Returns the draft's number.
   */
  propose(content: T, by: ActorRef, at: Date, extra: { feedback?: string } = {}): number {
    invariant(!this.isRetired, "error.item_retired");
    const open = this.openDraft;
    if (open) {
      open.content = content;
      if (extra.feedback !== undefined) open.feedback = extra.feedback;
      if (open.state === "in_review") this.log(at, by, open.number, "in_review", "draft", "edited");
      open.state = "draft";
      return open.number;
    }
    const number = this.state.versions.length + 1;
    this.state.versions.push({
      number,
      state: "draft",
      content,
      basedOn: this.liveVersion?.number ?? null,
      createdBy: by,
      createdAt: at,
      ...(extra.feedback !== undefined ? { feedback: extra.feedback } : {}),
    });
    this.log(at, by, number, "none", "draft");
    return number;
  }

  /** Draft → InReview: the draft enters the queue its review policy chooses. */
  submit(number: number, by: ActorRef, at: Date, queue: ReviewQueueName = "curator_queue"): void {
    const v = this.version(number);
    invariant(v.state === "draft" || v.state === "in_review", "error.version_not_open", { version: number, state: v.state });
    const from = v.state;
    v.state = "in_review";
    v.queue = queue;
    this.log(at, by, number, from, "in_review", queue);
  }

  /** Moves an in-review version to another queue (e.g. doubted by the AI reviewer → curator queue). */
  requeue(number: number, queue: ReviewQueueName, by: ActorRef, at: Date, doubts?: string[]): void {
    const v = this.version(number);
    invariant(v.state === "in_review", "error.version_not_in_review", { version: number });
    v.queue = queue;
    if (doubts) v.doubts = doubts;
    this.log(at, by, number, "in_review", "in_review", queue);
  }

  /**
   * Approves a draft or in-review version. Optional `edits` replace the content first
   * (reviewers may approve their own edits made while reviewing, AC-C10).
   * Refused if the version was based on an approved version that is no longer live: the editor rebases.
   * The previous live version becomes Superseded.
   */
  approve(
    number: number,
    by: ActorRef,
    at: Date,
    options: { approval: ApprovalKind; edits?: T; editImpact?: EditImpact },
  ): Version<T> {
    invariant(!this.isRetired, "error.item_retired");
    const v = this.version(number);
    invariant(v.state === "draft" || v.state === "in_review", "error.version_not_open", { version: number, state: v.state });
    const live = this.liveVersion;
    invariant((live?.number ?? null) === v.basedOn, "error.draft_needs_rebase", {
      version: number,
      basedOn: v.basedOn,
      live: live?.number ?? null,
    });
    if (options.edits !== undefined) v.content = options.edits;
    if (live) {
      live.state = "superseded";
      this.log(at, by, live.number, "approved", "superseded");
    }
    const from = v.state;
    v.state = "approved";
    v.reviewedBy = by;
    v.reviewedAt = at;
    v.approval = options.approval;
    if (options.editImpact) v.editImpact = options.editImpact;
    this.log(at, by, number, from, "approved", options.approval);
    return v;
  }

  reject(number: number, by: ActorRef, at: Date, reason: string): void {
    const v = this.version(number);
    invariant(v.state === "draft" || v.state === "in_review", "error.version_not_open", { version: number });
    const from = v.state;
    v.state = "rejected";
    v.reviewedBy = by;
    v.reviewedAt = at;
    v.rejectionReason = reason;
    this.log(at, by, number, from, "rejected", reason);
  }

  /** Adds a hold; returns false if a hold with that reason is already present. */
  hold(reason: HoldReason, by: ActorRef, at: Date, cause?: string): boolean {
    if (this.state.holds.some((h) => h.reason === reason)) return false;
    this.state.holds.push({ reason, placedAt: at, placedBy: by, ...(cause ? { cause } : {}) });
    this.log(at, by, null, "live", `held:${reason}`, cause);
    return true;
  }

  /** Removes the hold with this reason; returns false if there was none. */
  release(reason: HoldReason, by: ActorRef, at: Date): boolean {
    const before = this.state.holds.length;
    this.state.holds = this.state.holds.filter((h) => h.reason !== reason);
    if (this.state.holds.length === before) return false;
    this.log(at, by, null, `held:${reason}`, "released");
    return true;
  }

  retire(by: ActorRef, at: Date, reason: string): boolean {
    if (this.state.retired) return false;
    this.state.retired = { retiredAt: at, retiredBy: by, reason };
    const open = this.openDraft;
    if (open) {
      open.state = "rejected";
      open.rejectionReason = "item_retired";
    }
    this.log(at, by, null, "live", "retired", reason);
    return true;
  }

  private log(at: Date, by: ActorRef, version: number | null, from: string, to: string, reason?: string): void {
    this.state.transitions.push({ at, by, version, from, to, ...(reason ? { reason } : {}) });
  }
}
