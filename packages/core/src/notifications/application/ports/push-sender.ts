import type { AlertType } from "../../domain/contract/alert-types.js";
import type { Opens } from "../../domain/contract/opens.js";
import type { SendOutcome } from "../../domain/deliveries/send-outcome.js";
import type { ProviderHealth } from "./email-sender.js";

export interface PushMessage {
  /** A repeat of the same notice replaces the first on the phone. */
  noticeId: string;
  brandId: string;
  token: string;
  alertType: AlertType;
  title: string;
  body: string;
  /** IDs only: never a name, a result or a link (N29). */
  opens: Opens;
  expiresAt: Date;
}

export interface PushSender {
  /** Must answer within the send timeout, and never throws. */
  send(message: PushMessage): Promise<SendOutcome>;
  health(): ProviderHealth;
}
