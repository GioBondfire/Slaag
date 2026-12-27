import type { ReadyEmail } from "../../../application/content/ready-email.js";
import type { EmailSender, ProviderHealth } from "../../../application/ports/email-sender.js";
import type { PushMessage, PushSender } from "../../../application/ports/push-sender.js";
import type { AlertType } from "../../../domain/contract/alert-types.js";
import type { SendOutcome } from "../../../domain/deliveries/send-outcome.js";

export interface SentEmail {
  recipient: string;
  subject: string;
  html: string;
  text: string;
  brandId: string | null;
  unsubscribeAddress: string | null;
  deliveryId: string;
  attempt: number;
  alertType: AlertType;
}

/** What the provider does next. Without a plan, everything is accepted. */
class Plan<M> {
  /** Every call the provider got, whatever it answered. */
  readonly calls: M[] = [];
  state: ProviderHealth = "up";
  private readonly next: ((message: M) => SendOutcome | Promise<SendOutcome>)[] = [];
  /** For calls with no answer planned. */
  usually: (message: M) => SendOutcome | Promise<SendOutcome> = () => ({ kind: "accepted" });

  answer(...answers: (SendOutcome | ((message: M) => SendOutcome | Promise<SendOutcome>))[]): void {
    this.next.push(...answers.map((a) => (typeof a === "function" ? a : () => a)));
  }
  health(): ProviderHealth {
    return this.state;
  }
  protected async called(message: M): Promise<SendOutcome> {
    this.calls.push(message);
    return (this.next.shift() ?? this.usually)(message);
  }
}

export class FakeEmailSender extends Plan<SentEmail> implements EmailSender {
  send(email: ReadyEmail, about: { deliveryId: string; attempt: number; alertType: AlertType }): Promise<SendOutcome> {
    return this.called({ ...email.reveal(), brandId: email.brandId, unsubscribeAddress: email.unsubscribeAddress, ...about });
  }
}
export class FakePushSender extends Plan<PushMessage> implements PushSender {
  send(message: PushMessage): Promise<SendOutcome> {
    return this.called(message);
  }
}
