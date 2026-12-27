import { z } from "zod";
import type { EmailFeedbackTranslator, TranslatedFeedback } from "../../../application/ports/email-feedback.js";
import { type FetchText, isSnsAddress, json, SnsVerifier } from "./sns-message.js";

const Recipients = z.array(z.object({ emailAddress: z.string() })).default([]);
/** An SES event, as far as we use it. The addresses in it go no further than `address` below. */
const SesEvent = z.object({
  eventType: z.string(),
  mail: z.object({ timestamp: z.string(), tags: z.record(z.string(), z.array(z.string())).default({}) }),
  delivery: z.object({ timestamp: z.string() }).optional(),
  bounce: z.object({ bounceType: z.string(), bounceSubType: z.string().default(""), bouncedRecipients: Recipients, timestamp: z.string() }).optional(),
  complaint: z.object({ complainedRecipients: Recipients, complaintFeedbackType: z.string().nullish(), timestamp: z.string() }).optional(),
  reject: z.object({ reason: z.string() }).optional(),
});
type SesEvent = z.infer<typeof SesEvent>;

const fetchFromSns: FetchText = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: "error" });
  if (!response.ok) throw new Error(`SNS answered ${response.status}`);
  return response.text();
};

/** SES events through SNS → Slaag's own words. */
export class SesFeedbackTranslator implements EmailFeedbackTranslator {
  private readonly verifier: SnsVerifier;
  constructor(
    topics: readonly string[],
    private readonly fetchText: FetchText = fetchFromSns,
  ) {
    this.verifier = new SnsVerifier(topics, fetchText);
  }

  async translate(raw: string): Promise<TranslatedFeedback[] | null> {
    const message = await this.verifier.verified(raw);
    if (!message) return null;
    if (message.Type === "SubscriptionConfirmation") {
      // Our own topic asks whether this address is ours.
      if (!message.SubscribeURL || !isSnsAddress(message.SubscribeURL, message.TopicArn)) return null;
      await this.fetchText(message.SubscribeURL);
      return [];
    }
    if (message.Type !== "Notification") return [];
    const event = SesEvent.safeParse(json(message.Message));
    const deliveryId = event.data?.mail.tags.delivery_id?.[0];
    if (!event.success || !deliveryId) return [];
    const attempt = Number(event.data.mail.tags.attempt?.[0]);
    const about = { reportId: message.MessageId, deliveryId, attempt: Number.isInteger(attempt) && attempt > 0 ? attempt : null };
    const report = whatHappened(event.data);
    return report ? [{ ...about, ...report }] : [];
  }
}

type Report = Pick<TranslatedFeedback, "kind" | "reason" | "occurredAt" | "address">;

function whatHappened(event: SesEvent): Report | null {
  const { mail, delivery, bounce, complaint, reject } = event;
  switch (event.eventType) {
    case "Send":
      return { kind: "accepted", reason: null, occurredAt: new Date(mail.timestamp), address: null };
    case "Delivery":
      return { kind: "accepted", reason: null, occurredAt: new Date(delivery?.timestamp ?? mail.timestamp), address: null };
    case "Bounce": {
      if (!bounce) return null;
      const permanent = bounce.bounceType === "Permanent";
      return {
        kind: permanent ? "permanentBounce" : "temporaryBounce",
        reason: code(`${bounce.bounceType}/${bounce.bounceSubType}`),
        occurredAt: new Date(bounce.timestamp),
        address: permanent ? (bounce.bouncedRecipients[0]?.emailAddress ?? null) : null,
      };
    }
    case "Complaint":
      // "not-spam" takes back a wrong spam mark: it is no complaint and must block nobody.
      if (!complaint || complaint.complaintFeedbackType === "not-spam") return null;
      return { kind: "complaint", reason: complaint.complaintFeedbackType ? code(complaint.complaintFeedbackType) : null, occurredAt: new Date(complaint.timestamp), address: complaint.complainedRecipients[0]?.emailAddress ?? null };
    case "Reject":
      return { kind: "rejected", reason: code(reject?.reason ?? "rejected"), occurredAt: new Date(mail.timestamp), address: null };
    default:
      return null;
  }
}

/** A provider's code is safe to keep; free text could quote an address. */
const code = (text: string): string => text.replace(/[^A-Za-z0-9/_ -]/g, "").slice(0, 60);
