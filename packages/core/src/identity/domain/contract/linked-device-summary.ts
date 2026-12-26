import type { UserId } from "../../../shared/kernel/actor.js";

/** One line of the parent's device list (AC-A12, I64). */
export interface LinkedDeviceSummary {
  /** Stable; what `unlinkDevice` takes. */
  linkId: string;
  childId: UserId;
  label: string;
  platform: "android" | "web";
  linkedAt: Date;
  linkedBy: UserId;
  lastSeenAt: Date | null;
}
