import type { StaffPermission, UserId } from "../../shared/kernel/actor.js";
import type { PushHolder } from "../domain/contract/push-holder.js";
import type { TakenDelivery } from "../domain/contract/taken-delivery.js";

/** For Notifications: `takeDelivery` just before sending, `finishDelivery` when sent or given up. */
export interface IdentityForNotifications {
  /** Holds the address and link in plain text: send it, never log or store it. */
  takeDelivery(deliveryId: string): Promise<TakenDelivery>;
  finishDelivery(deliveryId: string, result: "sent" | "failedForGood"): Promise<void>;
  /** Only an address its owner has proven; null for a child, an erased User or an unproven one. */
  getEmailAddress(userId: UserId): Promise<string | null>;
  /** Also an unproven address: to look up whether it is blocked, never to send to. */
  getUnprovenEmailAddress(userId: UserId): Promise<string | null>;
  isPushHolderLive(holder: PushHolder): Promise<boolean>;
  /** Active staff who hold this very permission. */
  getStaffWith(permission: StaffPermission): Promise<UserId[]>;
}
