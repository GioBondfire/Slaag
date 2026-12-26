import type { ChildActor } from "../../shared/kernel/actor.js";

/** For Prep, once when a prep session starts (I20). */
export interface IdentityForPrep {
  /** Whether the device or hand-over this child came in through still stands. If it throws, start nothing. */
  isSignInMethodLive(child: ChildActor): Promise<boolean>;
}
