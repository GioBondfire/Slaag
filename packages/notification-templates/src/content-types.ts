/**
 * What each message needs, by alert type. Types only, with no imports: the content loaders in
 * packages/core return these shapes. A child's first name and score may be in a push; weak topics,
 * the next step, links and addresses only in an email (O-N1).
 */
export type StrategyName = "incremental" | "standard" | "lastMinute";

/** An email with its own link; null where there is only something to tell. */
interface WithLink {
  link: string | null;
}
interface AboutTest {
  childName: string;
  subject: string;
  title: string;
  /** yyyy-mm-dd */
  date: string;
}
interface CompletedSession {
  childName: string;
  subject: string;
  scorePercent: number;
}
interface CompletedPortion {
  childName: string;
  subject: string;
  title: string;
  masteryPercent: number;
}

export interface EmailContents {
  verifyEmail: WithLink;
  existingSignIn: WithLink;
  googleSignIn: WithLink;
  resetPassword: WithLink;
  staffInvitation: WithLink;
  staffInvitationExisting: WithLink;
  parentInvited: WithLink;

  accountDeletionStarted: Record<never, never>;
  accountDeleted: Record<never, never>;

  paymentOverdue: Record<never, never>;
  subscriptionSuspended: Record<never, never>;
  subscriptionReactivated: Record<never, never>;
  cancellationConfirmed: { effectiveOn: string };
  feeChanging: { amountCents: number; effectiveOn: string };
  refundIssued: { amountCents: number };

  testAdded: AboutTest;
  testChanged: AboutTest;
  sessionMissed: { childName: string; subject: string; scheduledAt: Date | null };
  sessionCompleted: CompletedSession & { completedAt: Date; weakTopics: readonly string[]; nextStep: string | null };
  portionCompleted: CompletedPortion & { nextStep: string | null };
  strategySwitched: AboutTest & { strategy: StrategyName };
  strategySwitchSuggested: AboutTest & { strategy: StrategyName };
  notEnoughTime: AboutTest;
  weeklyDigest: {
    children: readonly { childName: string; sessionsCompleted: number; sessionsMissed: number; readinessPercent: number | null; upcoming: readonly { subject: string; title: string; date: string }[] }[];
  };

  usageLimitReached: { limitKey: string; subjectType: string; subjectId: string };
  contentBudgetReached: { percent: number };
  sourcePipelinePaused: { sourceDocumentId: string };
  questionHeld: { questionId: string };
}

export interface PushContents {
  testAdded: AboutTest;
  testChanged: AboutTest;
  sessionDue: { childName: string; subject: string };
  sessionDueChild: { subject: string };
  sessionMissed: { childName: string; subject: string };
  sessionCompleted: CompletedSession;
  portionCompleted: CompletedPortion;
  strategySwitched: { childName: string; subject: string; strategy: StrategyName };
  strategySwitchSuggested: { childName: string; subject: string; strategy: StrategyName };
  notEnoughTime: { childName: string; subject: string };
}
