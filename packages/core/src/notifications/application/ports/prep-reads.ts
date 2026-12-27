export type Strategy = "incremental" | "standard" | "lastMinute";

export interface TestFacts {
  subject: string;
  title: string;
  /** yyyy-mm-dd */
  date: string;
}
export interface SessionFacts {
  subject: string;
  scheduledAt: Date | null;
  /** Null until completed; for an offline prep session, when it really finished. */
  completed: { at: Date; scorePercent: number; weakTopics: string[]; nextStep: string | null } | null;
}
export interface DigestChild {
  childId: string;
  sessionsCompleted: number;
  sessionsMissed: number;
  readinessPercent: number | null;
  upcoming: TestFacts[];
}

/** What Notifications asks Prep (§9.2). Null: the thing no longer stands, so nothing is sent. */
export interface PrepReads {
  /** Whether this revision of the prep session is the latest and still has to be done (N31). */
  isSessionDue(sessionId: string, revision: number): Promise<boolean>;
  sessionFacts(sessionId: string): Promise<SessionFacts | null>;
  testFacts(assessmentId: string): Promise<TestFacts | null>;
  portionFacts(portionId: string): Promise<{ subject: string; title: string; masteryPercent: number; nextStep: string | null } | null>;
  strategyFacts(assessmentId: string): Promise<(TestFacts & { current: Strategy; suggested: Strategy | null }) | null>;
  /** The account's children in this brand, for one digest week (N28). */
  digestFigures(accountId: string, brandId: string, week: { from: Date; to: Date }): Promise<DigestChild[]>;
}
