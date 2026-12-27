import type { AlertType } from "../../domain/contract/alert-types.js";
import type { SendOutcome } from "../../domain/deliveries/send-outcome.js";
import type { ReadyEmail } from "../content/ready-email.js";

/** `halfOpen`: the provider was failing; try one before the rest. */
export type ProviderHealth = "up" | "halfOpen" | "down";

export interface EmailSender {
  /** Must answer within the send timeout, and never throws: what it can't tell is `unknown`. */
  send(email: ReadyEmail, about: { deliveryId: string; attempt: number; alertType: AlertType }): Promise<SendOutcome>;
  health(): ProviderHealth;
}
