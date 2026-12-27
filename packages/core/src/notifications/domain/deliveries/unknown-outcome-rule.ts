import type { AlertDefinition } from "../catalogue/alert-catalogue.js";
import type { Channel } from "../contract/alert-types.js";
import { NotificationSettings as S } from "../notification-settings.js";

/**
 * What to do when nobody knows whether a message went out (N6): how long to wait for the email
 * provider's own report, and whether to send again after that. No report ever comes for a push.
 */
export function unknownOutcomeRule(definition: AlertDefinition, channel: Channel): { waitMs: number; then: "sendAgain" | "giveUp" } {
  if (definition.unknownOutcome === "waitForFeedback") return { waitMs: S.billingFeedbackWait, then: "giveUp" };
  return { waitMs: channel === "push" ? 0 : S.feedbackWait, then: "sendAgain" };
}
