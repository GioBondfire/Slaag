import type { TakenDelivery } from "../domain/contract/taken-delivery.js";

/** For Notifications: `takeDelivery` just before sending, `finishDelivery` when sent or given up. */
export interface IdentityForNotifications {
  /** Holds the address and link in plain text: send it, never log or store it. */
  takeDelivery(deliveryId: string): Promise<TakenDelivery>;
  finishDelivery(deliveryId: string, result: "sent" | "failedForGood"): Promise<void>;
}
