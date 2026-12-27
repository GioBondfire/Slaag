import type { AlertType, Channel, Lane } from "../contract/alert-types.js";
import { time } from "../notification-settings.js";
import type { Audience } from "./audience.js";

/** `essential` and `staff` are never muted; only `essential` still goes out after a spam complaint. */
export type AlertClass = "alert" | "digest" | "essential" | "staff";

/** The contexts whose read side an alert needs. It is switched on only once all of them exist. */
export type SourceContext = "identity" | "account" | "prep" | "billing";

export interface AlertDefinition {
  class: AlertClass;
  audience: Audience;
  channels: readonly Channel[];
  /** The email's lane; a push always takes the push lane. */
  emailLane: Exclude<Lane, "push">;
  /** Counted from when the notice is due. */
  staleAfter: number;
  mutable: boolean;
  /** Billing notices wait for the provider's report and are never repeated by themselves (N6). */
  unknownOutcome: "sendAgain" | "waitForFeedback";
  /** Something just happened: due within five minutes and ahead of reminders in the push lane (N30). */
  fiveMinutes: boolean;
  /** Sent only while the account has access (N11). */
  needsAccess: boolean;
  /** Identity keeps the address until told the email is finished. */
  finishesHeldAddress: boolean;
  reads: readonly SourceContext[];
}

const { MINUTE, HOUR, DAY } = time;

const base = { emailLane: "standard", mutable: false, unknownOutcome: "sendAgain", fiveMinutes: false, needsAccess: false, finishesHeldAddress: false } as const;

const toParents = {
  ...base,
  class: "alert",
  audience: { kind: "parents" },
  channels: ["push", "email"],
  staleAfter: 24 * HOUR,
  mutable: true,
  fiveMinutes: true,
  needsAccess: true,
  reads: ["identity", "account", "prep", "billing"],
} as const satisfies AlertDefinition;

const reminder = { ...toParents, channels: ["push"], staleAfter: 30 * MINUTE, fiveMinutes: false } as const;

const signIn = {
  ...base,
  class: "essential",
  audience: { kind: "heldAddress", holder: "identity" },
  channels: ["email"],
  emailLane: "urgent",
  finishesHeldAddress: true,
  reads: ["identity"],
} as const;

const billing = {
  ...base,
  class: "essential",
  audience: { kind: "owner" },
  channels: ["email"],
  staleAfter: 72 * HOUR,
  unknownOutcome: "waitForFeedback",
  reads: ["identity", "account", "billing"],
} as const satisfies AlertDefinition;

const toStaff = { ...base, class: "staff", channels: ["email"], staleAfter: 72 * HOUR, reads: ["identity"] } as const;
const administrators = { kind: "staff", permission: "system_administrator" } as const;
const curators = { kind: "staff", permission: "content_curator" } as const;

/** THE table: which alert goes to whom, how, and for how long it is worth sending (N1). Data only. */
export const ALERT_CATALOGUE: Record<AlertType, AlertDefinition> = {
  testAdded: toParents,
  testChanged: toParents,
  sessionDue: reminder,
  sessionDueChild: { ...reminder, audience: { kind: "child" }, mutable: false },
  sessionMissed: toParents,
  sessionCompleted: toParents,
  portionCompleted: toParents,
  strategySwitched: toParents,
  strategySwitchSuggested: toParents,
  notEnoughTime: toParents,
  weeklyDigest: { ...toParents, class: "digest", channels: ["email"], emailLane: "bulk", staleAfter: 18 * HOUR, fiveMinutes: false },

  // As long as Identity keeps each link or notice; its own answer decides just before sending.
  verifyEmail: { ...signIn, staleAfter: DAY },
  existingSignIn: { ...signIn, staleAfter: DAY },
  googleSignIn: { ...signIn, staleAfter: DAY },
  resetPassword: { ...signIn, staleAfter: HOUR },
  staffInvitation: { ...signIn, staleAfter: 7 * DAY },
  staffInvitationExisting: { ...signIn, staleAfter: 7 * DAY },
  parentInvited: { ...signIn, audience: { kind: "heldAddress", holder: "invitation" }, staleAfter: 7 * DAY, finishesHeldAddress: false, reads: ["account"] },

  paymentOverdue: billing,
  subscriptionSuspended: billing,
  subscriptionReactivated: billing,
  cancellationConfirmed: billing,
  feeChanging: billing,
  refundIssued: billing,

  // The first must not finish the address: the last email still needs it (N18, N26).
  accountDeletionStarted: { ...signIn, emailLane: "standard", staleAfter: 30 * DAY, finishesHeldAddress: false },
  accountDeleted: { ...signIn, emailLane: "standard", staleAfter: 30 * DAY },

  usageLimitReached: { ...toStaff, audience: administrators },
  contentBudgetReached: { ...toStaff, audience: administrators },
  sourcePipelinePaused: { ...toStaff, audience: curators },
  questionHeld: { ...toStaff, audience: curators },
};
