import type { EmailContents, StrategyName } from "../content-types.js";
import type { MessageKey, Texts } from "../texts.js";

/** An email as plain data; the layout turns it into HTML, so no template styles anything itself. */
export type Block =
  | { kind: "text"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "figures"; rows: readonly (readonly [label: string, value: string])[] }
  | { kind: "button"; label: string; href: string };

export interface EmailDocument {
  /** Also the heading. */
  subject: string;
  blocks: Block[];
}

export interface EmailContext extends Texts {
  brandName: string;
  origin: string;
  /** Where the alert's own screen is; null where it has none. */
  opens: string | null;
}

type Writer<T extends keyof EmailContents> = (content: EmailContents[T], x: EmailContext) => EmailDocument;

const text = (value: string): Block => ({ kind: "text", text: value });
const button = (label: string, href: string | null): Block[] => (href === null ? [] : [{ kind: "button", label, href }]);
const figures = (...rows: (readonly [string, string])[]): Block => ({ kind: "figures", rows });

const signIn =
  (subject: MessageKey, body: MessageKey, label: MessageKey, { ignorable = true } = {}) =>
  ({ link }: { link: string | null }, { t, brandName }: EmailContext): EmailDocument => ({
    subject: t(subject),
    blocks: [text(t(body, { brand: brandName })), ...button(t(label), link), ...(ignorable ? [text(t("notif_ignore"))] : [])],
  });

const billing =
  <T extends object>(subject: MessageKey, body: MessageKey, values: (content: T, x: EmailContext) => Record<string, string> = () => ({})) =>
  (content: T, x: EmailContext): EmailDocument => ({
    subject: x.t(subject),
    blocks: [text(x.t(body, values(content, x))), ...button(x.t("notif_email_billing_button"), x.opens)],
  });

const STRATEGY: Record<StrategyName, MessageKey> = { incremental: "notif_strategy_incremental", standard: "notif_strategy_standard", lastMinute: "notif_strategy_last_minute" };
export const strategyName = (strategy: StrategyName, { t }: Texts): string => t(STRATEGY[strategy]);

interface AboutTest {
  childName: string;
  subject: string;
  title: string;
  date: string;
}
const aboutTest =
  (subject: MessageKey, body: MessageKey, label: MessageKey) =>
  (test: AboutTest & { strategy?: StrategyName }, x: EmailContext): EmailDocument => ({
    subject: x.t(subject, { child: test.childName }),
    blocks: [
      text(x.t(body, test.strategy ? { strategy: strategyName(test.strategy, x) } : {})),
      figures([x.t("notif_test_line"), test.title], [x.t("notif_subject_line"), test.subject], [x.t("notif_date_line"), x.day(test.date)]),
      ...button(x.t(label), x.opens),
    ],
  });

const staff = (subject: string, body: string, rows: (readonly [string, string])[], x: EmailContext): EmailDocument => ({
  subject,
  blocks: [text(body), ...(rows.length > 0 ? [figures(...rows)] : []), ...button(x.t("notif_open_back_office"), x.origin)],
});

const nextStep = (step: string | null, { t }: Texts): Block[] => (step === null ? [] : [{ kind: "heading", text: t("notif_next_step") }, text(step)]);

/** One writer per alert type that is emailed: a type without one doesn't compile (AC-X6). */
export const EMAILS: { [T in keyof EmailContents]: Writer<T> } = {
  verifyEmail: signIn("notif_email_verify_subject", "notif_email_verify_body", "notif_email_verify_button"),
  existingSignIn: signIn("notif_email_existing_subject", "notif_email_existing_body", "notif_email_sign_in_button"),
  googleSignIn: signIn("notif_email_google_subject", "notif_email_google_body", "notif_email_sign_in_button"),
  resetPassword: signIn("notif_email_reset_subject", "notif_email_reset_body", "notif_email_reset_button"),
  staffInvitation: signIn("notif_email_staff_invite_subject", "notif_email_staff_invite_body", "notif_email_staff_invite_button"),
  staffInvitationExisting: signIn("notif_email_staff_existing_subject", "notif_email_staff_existing_body", "notif_email_sign_in_button", { ignorable: false }),
  parentInvited: signIn("notif_email_parent_invite_subject", "notif_email_parent_invite_body", "notif_email_parent_invite_button"),

  accountDeletionStarted: (_, { t }) => ({ subject: t("notif_email_deletion_started_subject"), blocks: [text(t("notif_email_deletion_started_body"))] }),
  accountDeleted: (_, { t, brandName }) => ({ subject: t("notif_email_deleted_subject"), blocks: [text(t("notif_email_deleted_body", { brand: brandName }))] }),

  paymentOverdue: billing("notif_email_overdue_subject", "notif_email_overdue_body"),
  subscriptionSuspended: billing("notif_email_suspended_subject", "notif_email_suspended_body"),
  subscriptionReactivated: billing("notif_email_reactivated_subject", "notif_email_reactivated_body"),
  cancellationConfirmed: billing<EmailContents["cancellationConfirmed"]>("notif_email_cancelled_subject", "notif_email_cancelled_body", (c, x) => ({ date: x.day(c.effectiveOn) })),
  feeChanging: billing<EmailContents["feeChanging"]>("notif_email_fee_subject", "notif_email_fee_body", (c, x) => ({ date: x.day(c.effectiveOn), amount: x.rand(c.amountCents) })),
  refundIssued: billing<EmailContents["refundIssued"]>("notif_email_refund_subject", "notif_email_refund_body", (c, x) => ({ amount: x.rand(c.amountCents) })),

  testAdded: aboutTest("notif_email_test_added_subject", "notif_email_test_added_body", "notif_email_view_test"),
  testChanged: aboutTest("notif_email_test_changed_subject", "notif_email_test_changed_body", "notif_email_view_test"),
  strategySwitched: aboutTest("notif_email_strategy_subject", "notif_email_strategy_body", "notif_email_view_plan"),
  strategySwitchSuggested: aboutTest("notif_email_suggested_subject", "notif_email_suggested_body", "notif_email_view_plan"),
  notEnoughTime: aboutTest("notif_email_not_enough_subject", "notif_email_not_enough_body", "notif_email_view_plan"),

  sessionMissed: ({ childName: child, subject, scheduledAt }, x) => ({
    subject: x.t("notif_email_missed_subject", { child }),
    blocks: [
      text(x.t("notif_email_missed_body", { child, subject })),
      ...(scheduledAt ? [figures([x.t("notif_email_missed_when"), x.moment(scheduledAt)])] : []),
      ...button(x.t("notif_email_view_plan_session"), x.opens),
    ],
  }),
  sessionCompleted: ({ childName: child, subject, scorePercent, completedAt, weakTopics, nextStep: step }, x) => ({
    subject: x.t("notif_email_completed_subject", { child }),
    blocks: [
      text(x.t("notif_email_completed_body", { child, subject })),
      figures([x.t("notif_email_score"), x.percent(scorePercent)], [x.t("notif_email_completed_at"), x.moment(completedAt)], ...(weakTopics.length > 0 ? [[x.t("notif_weak_topics"), weakTopics.join(", ")] as const] : [])),
      ...nextStep(step, x),
      ...button(x.t("notif_email_view_session"), x.opens),
    ],
  }),
  portionCompleted: ({ childName: child, subject, title, masteryPercent, nextStep: step }, x) => ({
    subject: x.t("notif_email_portion_subject", { child }),
    blocks: [
      text(x.t("notif_email_portion_body", { child, title })),
      figures([x.t("notif_subject_line"), subject], [x.t("notif_email_mastery"), x.percent(masteryPercent)]),
      ...nextStep(step, x),
      ...button(x.t("notif_email_view_portion"), x.opens),
    ],
  }),
  weeklyDigest: ({ children }, x) => ({
    subject: x.t("notif_email_digest_subject"),
    blocks: [
      text(x.t("notif_email_digest_body")),
      ...children.flatMap((c): Block[] => [
        { kind: "heading", text: c.childName },
        figures(
          [x.t("notif_email_digest_done"), String(c.sessionsCompleted)],
          [x.t("notif_email_digest_missed"), String(c.sessionsMissed)],
          ...(c.readinessPercent === null ? [] : [[x.t("notif_email_digest_readiness"), x.percent(c.readinessPercent)] as const]),
          ...c.upcoming.map((test) => [x.t("notif_email_digest_upcoming"), `${test.title} (${test.subject}), ${x.day(test.date)}`] as const),
        ),
      ]),
      ...button(x.t("notif_email_digest_button"), x.opens),
    ],
  }),

  usageLimitReached: (c, x) => staff(x.t("notif_email_usage_subject"), x.t("notif_email_usage_body"), [[x.t("notif_email_usage_limit"), c.limitKey], [x.t("notif_email_usage_who"), `${c.subjectType} ${c.subjectId}`]], x),
  contentBudgetReached: ({ percent }, x) => staff(x.t("notif_email_budget_subject", { percent: String(percent) }), x.t("notif_email_budget_body"), [], x),
  sourcePipelinePaused: (c, x) => staff(x.t("notif_email_paused_subject"), x.t("notif_email_paused_body"), [[x.t("notif_email_source"), c.sourceDocumentId]], x),
  questionHeld: (c, x) => staff(x.t("notif_email_held_subject"), x.t("notif_email_held_body"), [[x.t("notif_email_question"), c.questionId]], x),
};
