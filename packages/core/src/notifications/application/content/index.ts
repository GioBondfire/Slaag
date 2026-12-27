import { notEnoughTimeContent, strategySwitchedContent, strategySwitchSuggestedContent, testAddedContent, testChangedContent } from "./assessment-content.js";
import { billingContent } from "./billing-content.js";
import type { ContentLoaders } from "./content-loader.js";
import { accountDeletedContent, deletionStartedContent } from "./deletion-content.js";
import { digestContent } from "./digest-content.js";
import { signInContent } from "./held-delivery-content.js";
import { invitationContent } from "./invitation-content.js";
import { portionCompletedContent, sessionCompletedContent, sessionDueChildContent, sessionDueContent, sessionMissedContent } from "./session-content.js";
import { contentBudgetContent, questionHeldContent, sourcePausedContent, usageLimitContent } from "./staff-content.js";

/** One loader per alert type: a type without one doesn't compile. */
export const CONTENT_LOADERS: ContentLoaders = {
  testAdded: testAddedContent,
  testChanged: testChangedContent,
  sessionDue: sessionDueContent,
  sessionDueChild: sessionDueChildContent,
  sessionMissed: sessionMissedContent,
  sessionCompleted: sessionCompletedContent,
  portionCompleted: portionCompletedContent,
  strategySwitched: strategySwitchedContent,
  strategySwitchSuggested: strategySwitchSuggestedContent,
  notEnoughTime: notEnoughTimeContent,
  weeklyDigest: digestContent,

  verifyEmail: signInContent("verifyEmail"),
  existingSignIn: signInContent("existingSignIn"),
  googleSignIn: signInContent("googleSignIn"),
  resetPassword: signInContent("resetPassword"),
  staffInvitation: signInContent("staffInvitation"),
  staffInvitationExisting: signInContent("staffInvitationExisting"),
  parentInvited: invitationContent,
  accountDeletionStarted: deletionStartedContent,
  accountDeleted: accountDeletedContent,

  paymentOverdue: billingContent<"paymentOverdue">(() => ({})),
  subscriptionSuspended: billingContent<"subscriptionSuspended">(() => ({})),
  subscriptionReactivated: billingContent<"subscriptionReactivated">(() => ({})),
  cancellationConfirmed: billingContent<"cancellationConfirmed">((n) => ({ effectiveOn: n.need("effectiveOn") })),
  feeChanging: billingContent<"feeChanging">((n) => ({ amountCents: n.need("amountCents"), effectiveOn: n.need("effectiveOn") })),
  refundIssued: billingContent<"refundIssued">((n) => ({ amountCents: n.need("amountCents") })),

  usageLimitReached: usageLimitContent,
  contentBudgetReached: contentBudgetContent,
  sourcePipelinePaused: sourcePausedContent,
  questionHeld: questionHeldContent,
};
