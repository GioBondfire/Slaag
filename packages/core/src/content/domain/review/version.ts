import type { ActorRef } from "../../../shared/kernel/actor.js";
import type { EditImpact } from "./edit-impact.js";

/** Draft → InReview → Approved → Superseded, or Rejected. */
export type VersionState = "draft" | "in_review" | "approved" | "superseded" | "rejected";

/** How an approved version got approved, for history and spot-check sampling. */
export type ApprovalKind =
  | "curator" // a curator approved at Gate 1, light review or Gate 2
  | "ai_review" // confident independent AI check (auto-approved)
  | "review_batch" // passing Gate 2 sample approved the whole batch
  | "derived"; // derived from a confirmed decision (placement, lineage re-pointing, approval of a candidate)

export interface Version<T> {
  number: number;
  state: VersionState;
  content: T;
  /** The approved version this draft was based on (null for the first version). */
  basedOn: number | null;
  createdBy: ActorRef;
  createdAt: Date;
  /** Curator feedback for "herskep met terugvoer" (AC-C37), kept with the version. */
  feedback?: string;
  reviewedBy?: ActorRef;
  reviewedAt?: Date;
  approval?: ApprovalKind;
  editImpact?: EditImpact;
  rejectionReason?: string;
  /** Reasons the AI reviewer doubted this version (shown in the curator queue). */
  doubts?: string[];
}
