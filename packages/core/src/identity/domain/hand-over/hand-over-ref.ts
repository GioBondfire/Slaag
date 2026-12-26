import type { UserId } from "../../../shared/kernel/actor.js";

/** The hand-over a child got in through. Nothing about it is stored (I41), so the reference holds it all. */
export interface HandOverIssue {
  parentUserId: UserId;
  /** When the parent handed over; re-signing never changes it. */
  issuedAt: Date;
  /** The parent sign-in it came from: gone means the hand-over is dead. */
  signInId: string;
}

/** Opaque to every other context (the child actor's `handOverRef`). */
export const handOverRef = (h: HandOverIssue): string => [h.parentUserId, h.issuedAt.getTime(), h.signInId].join("~");

export function parseHandOverRef(ref: string): HandOverIssue | null {
  const [parentUserId, issuedAt, signInId, ...rest] = ref.split("~");
  if (!parentUserId || !issuedAt || !signInId || rest.length > 0 || !/^\d+$/.test(issuedAt)) return null;
  return { parentUserId: parentUserId as UserId, issuedAt: new Date(Number(issuedAt)), signInId };
}
