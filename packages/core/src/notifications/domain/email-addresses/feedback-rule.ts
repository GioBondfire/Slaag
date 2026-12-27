import type { AlertClass } from "../catalogue/alert-catalogue.js";
import type { BlockedAddress, BlockReason } from "./blocked-address.js";

/** What the email provider reported about one email. `temporaryBounce`: it gave up, but the address exists. */
export type FeedbackKind = "accepted" | "permanentBounce" | "temporaryBounce" | "rejected" | "complaint";

/** What one report does. A complaint is about an email that did arrive. */
export const FEEDBACK_EFFECT: Record<FeedbackKind, { accepted: boolean; notDelivered: boolean; blocks: BlockReason | null }> = {
  accepted: { accepted: true, notDelivered: false, blocks: null },
  permanentBounce: { accepted: true, notDelivered: true, blocks: "doesNotExist" },
  temporaryBounce: { accepted: true, notDelivered: true, blocks: null },
  rejected: { accepted: false, notDelivered: true, blocks: null },
  complaint: { accepted: true, notDelivered: false, blocks: "complaint" },
};

export const mayEmail = (address: BlockedAddress | undefined, alertClass: AlertClass): boolean =>
  address === undefined || (address.reason === "complaint" && alertClass === "essential");
