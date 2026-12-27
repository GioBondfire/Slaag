import { SESv2Client, SESv2ServiceException, SendEmailCommand, type SendEmailCommandInput } from "@aws-sdk/client-sesv2";
import type { ReadyEmail } from "../../../application/content/ready-email.js";
import type { EmailSender } from "../../../application/ports/email-sender.js";
import type { SteadyClock } from "../../../application/ports/operations.js";
import type { SendOutcome } from "../../../domain/deliveries/send-outcome.js";
import { NotificationSettings } from "../../../domain/notification-settings.js";
import type { NotificationsSenders } from "../../notifications-senders.js";
import { CircuitBreaker } from "../circuit-breaker.js";
import { networkOutcome } from "../network-failure.js";

export interface SesSettings {
  /** An EU region. */
  region: string;
  /** Publishes send, delivery, bounce, complaint and reject events to our SNS topic. */
  configurationSet: string;
}
/** SES's client, as far as it is used here. */
export type SesClient = Pick<SESv2Client, "send">;

/** Amazon SES. Our delivery ID travels as a message tag and comes back in every report. */
export class SesEmailSender implements EmailSender {
  private readonly breaker: CircuitBreaker;
  constructor(
    private readonly settings: SesSettings,
    private readonly senders: NotificationsSenders,
    clock: SteadyClock,
    // One attempt per send: the library's own repeats would hide an email that went out twice.
    private readonly client: SesClient = new SESv2Client({ region: settings.region, maxAttempts: 1 }),
  ) {
    this.breaker = new CircuitBreaker(clock);
  }

  health() {
    return this.breaker.health();
  }

  async send(email: ReadyEmail, { deliveryId, attempt }: Parameters<EmailSender["send"]>[1]): Promise<SendOutcome> {
    const input = this.input(email, deliveryId, attempt);
    try {
      await this.client.send(new SendEmailCommand(input), { abortSignal: AbortSignal.timeout(NotificationSettings.sendTimeout) });
      return this.breaker.record({ kind: "accepted" });
    } catch (err) {
      return this.breaker.record(sesFailure(err));
    }
  }

  private input(email: ReadyEmail, deliveryId: string, attempt: number): SendEmailCommandInput {
    const { from, replyTo } = this.senders.of(email.brandId);
    const { recipient, subject, html, text } = email.reveal();
    const utf8 = (Data: string) => ({ Data, Charset: "UTF-8" });
    return {
      FromEmailAddress: from,
      ...(replyTo ? { ReplyToAddresses: [replyTo] } : {}),
      Destination: { ToAddresses: [recipient] },
      ConfigurationSetName: this.settings.configurationSet,
      EmailTags: [
        { Name: "delivery_id", Value: deliveryId },
        { Name: "attempt", Value: String(attempt) },
      ],
      Content: {
        Simple: {
          Subject: utf8(subject),
          Body: { Html: utf8(html), Text: utf8(text) },
          ...(email.unsubscribeAddress
            ? {
                Headers: [
                  { Name: "List-Unsubscribe", Value: `<${email.unsubscribeAddress}>` },
                  { Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" },
                ],
              }
            : {}),
        },
      },
    };
  }
}

/** About this one email. Everything else SES refuses is about our account or its load, and may pass. */
const REFUSED = new Set(["MessageRejected", "BadRequestException"]);

function sesFailure(err: unknown): SendOutcome {
  if (!(err instanceof SESv2ServiceException)) return networkOutcome(err);
  if (REFUSED.has(err.name)) return { kind: "refused", reason: err.name };
  const status = err.$metadata.httpStatusCode ?? 0;
  // An internal error may come after the email was taken; "unavailable" and refusals come before.
  return status >= 500 && status !== 503 ? { kind: "unknown" } : { kind: "tryAgain" };
}
