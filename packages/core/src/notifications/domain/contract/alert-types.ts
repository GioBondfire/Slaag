/** The published keys of the alert catalogue, defined once (NOTIFICATIONS-CONTEXT.md §4.3). */
export const ALERT_TYPES = [
  // Prep, to parents and children
  "testAdded",
  "testChanged",
  "sessionDue",
  "sessionDueChild",
  "sessionMissed",
  "sessionCompleted",
  "portionCompleted",
  "strategySwitched",
  "strategySwitchSuggested",
  "notEnoughTime",
  "weeklyDigest",
  // Identity, Account and Billing
  "verifyEmail",
  "existingSignIn",
  "googleSignIn",
  "resetPassword",
  "staffInvitation",
  "staffInvitationExisting",
  "parentInvited",
  "paymentOverdue",
  "subscriptionSuspended",
  "subscriptionReactivated",
  "cancellationConfirmed",
  "feeChanging",
  "refundIssued",
  "accountDeletionStarted",
  "accountDeleted",
  // Staff
  "usageLimitReached",
  "contentBudgetReached",
  "sourcePipelinePaused",
  "questionHeld",
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const CHANNELS = ["email", "push"] as const;
export type Channel = (typeof CHANNELS)[number];

/** Each lane has its own loop and limit, so a slow one never delays another (N15). */
export const LANES = ["urgent", "standard", "push", "bulk"] as const;
export type Lane = (typeof LANES)[number];
