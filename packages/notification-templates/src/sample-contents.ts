import type { EmailContents, PushContents } from "./content-types.js";

const test = { childName: "Anja", subject: "Natuurwetenskappe", title: "Kwartaal 3-toets", date: "2027-08-20" };
const link = "https://slaag.example/verify-email#token=voorbeeld";

/** One example per message, for the gallery and the tests: a new alert type needs one too. */
export const SAMPLE_EMAILS: EmailContents = {
  verifyEmail: { link },
  existingSignIn: { link: "https://slaag.example/sign-in" },
  googleSignIn: { link: "https://slaag.example/sign-in" },
  resetPassword: { link },
  staffInvitation: { link },
  staffInvitationExisting: { link: "https://office.example/sign-in" },
  parentInvited: { link },
  accountDeletionStarted: {},
  accountDeleted: {},
  paymentOverdue: {},
  subscriptionSuspended: {},
  subscriptionReactivated: {},
  cancellationConfirmed: { effectiveOn: "2027-09-01" },
  feeChanging: { amountCents: 14900, effectiveOn: "2027-09-01" },
  refundIssued: { amountCents: 14900 },
  testAdded: test,
  testChanged: test,
  sessionMissed: { childName: "Anja", subject: "Wiskunde", scheduledAt: new Date("2027-08-16T14:00:00Z") },
  sessionCompleted: { childName: "Anja", subject: "Wiskunde", scorePercent: 78, completedAt: new Date("2027-08-16T14:20:00Z"), weakTopics: ["Breuke", "Lengte en omtrek"], nextStep: "Môre: breuke vergelyk." },
  portionCompleted: { childName: "Anja", subject: "Wiskunde", title: "Hoofstuk 4: Breuke", masteryPercent: 85, nextStep: "Volgende: hoofstuk 5." },
  strategySwitched: { ...test, strategy: "lastMinute" },
  strategySwitchSuggested: { ...test, strategy: "incremental" },
  notEnoughTime: test,
  weeklyDigest: {
    children: [
      { childName: "Anja", sessionsCompleted: 4, sessionsMissed: 1, readinessPercent: 72, upcoming: [test] },
      { childName: "Ben", sessionsCompleted: 0, sessionsMissed: 0, readinessPercent: null, upcoming: [] },
    ],
  },
  usageLimitReached: { limitKey: "sign-in.password", subjectType: "user", subjectId: "user_123" },
  contentBudgetReached: { percent: 80 },
  sourcePipelinePaused: { sourceDocumentId: "src_123" },
  questionHeld: { questionId: "q_123" },
};

const about = { childName: "Anja", subject: "Sosiale Wetenskappe" };
export const SAMPLE_PUSHES: PushContents = {
  testAdded: test,
  testChanged: test,
  sessionDue: about,
  sessionDueChild: { subject: about.subject },
  sessionMissed: about,
  sessionCompleted: { ...about, scorePercent: 78 },
  portionCompleted: { ...about, title: "Hoofstuk 4", masteryPercent: 85 },
  strategySwitched: { ...about, strategy: "lastMinute" },
  strategySwitchSuggested: { ...about, strategy: "incremental" },
  notEnoughTime: about,
};
export const STAFF_EMAILS: readonly (keyof EmailContents)[] = ["staffInvitation", "staffInvitationExisting", "usageLimitReached", "contentBudgetReached", "sourcePipelinePaused", "questionHeld"];
