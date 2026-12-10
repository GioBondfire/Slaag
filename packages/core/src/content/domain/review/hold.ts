import type { ActorRef } from "../../../shared/kernel/actor.js";

/** Reasons an item is kept out of the catalogue. */
export type HoldReason = "problem_reports" | "material_edit_awaiting_review";

export interface Hold {
  reason: HoldReason;
  placedAt: Date;
  placedBy: ActorRef;
  /** What caused it, e.g. the fact whose material edit held this question. */
  cause?: string;
}

export interface Retirement {
  retiredAt: Date;
  retiredBy: ActorRef;
  reason: string;
}
