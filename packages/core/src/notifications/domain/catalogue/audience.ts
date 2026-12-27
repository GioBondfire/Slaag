import type { StaffPermission } from "../../../shared/kernel/actor.js";

/** Who an alert type goes to. `heldAddress`: another context holds the address and hands it over at sending. */
export type Audience =
  | { kind: "parents" }
  | { kind: "owner" }
  | { kind: "child" }
  | { kind: "staff"; permission: StaffPermission }
  | { kind: "heldAddress"; holder: "identity" | "invitation" };

/** One recipient: a User, or a delivery or invitation whose address another context holds. */
export interface Recipient {
  kind: "user" | "heldDelivery" | "invitation";
  ref: string;
}
