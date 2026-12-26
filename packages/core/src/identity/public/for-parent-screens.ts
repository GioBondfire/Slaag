import type { Actor } from "../../shared/kernel/actor.js";
import type { LinkedDeviceSummary } from "../domain/contract/linked-device-summary.js";

/** For the parent screens' reads. */
export interface IdentityForParentScreens {
  /** The devices of the parent's own children, in this brand. */
  getLinkedDevices(input: { actor: Actor }): Promise<LinkedDeviceSummary[]>;
}
