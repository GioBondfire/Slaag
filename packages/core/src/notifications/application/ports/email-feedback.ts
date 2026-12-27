import type { FeedbackKind } from "../../domain/email-addresses/feedback-rule.js";

/** One provider report, in Slaag's words. `address` is hashed at once and never stored (N21). */
export interface TranslatedFeedback {
  /** The report's own ID, not the email's: a repeat is recognised by it. */
  reportId: string;
  deliveryId: string;
  attempt: number | null;
  kind: FeedbackKind;
  reason: string | null;
  occurredAt: Date;
  /** The address the report names; only for a permanent bounce or a complaint. */
  address: string | null;
}

export interface EmailFeedbackTranslator {
  /**
   * Checks the signature and the topic on the original bytes. `null`: not genuine, or not ours.
   * An empty list: genuine, with nothing in it for us.
   */
  translate(raw: string): Promise<TranslatedFeedback[] | null>;
}
