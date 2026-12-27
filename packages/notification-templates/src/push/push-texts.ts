import type { PushContents } from "../content-types.js";
import { strategyName } from "../email/email-document.js";
import { type MessageKey, type Texts, textsIn } from "../texts.js";

export interface PushText {
  title: string;
  body: string;
}
/** What Android shows without expanding, roughly; a test keeps every text within it. */
export const PUSH_LIMITS = { title: 50, body: 120 } as const;

type Writer<T extends keyof PushContents> = (content: PushContents[T], x: Texts) => PushText;

const text = (title: MessageKey, body: MessageKey) => (x: Texts, values: Record<string, string>): PushText => ({ title: x.t(title, values), body: x.t(body, values) });

const aboutSubject =
  (title: MessageKey, body: MessageKey) =>
  ({ childName, subject }: { childName: string; subject: string }, x: Texts): PushText =>
    text(title, body)(x, { child: childName, subject });

/** A child's first name and score are allowed here; weak topics, the next step and links are not (O-N1). */
export const PUSHES: { [T in keyof PushContents]: Writer<T> } = {
  testAdded: aboutSubject("notif_push_test_added_title", "notif_push_test_added_body"),
  testChanged: aboutSubject("notif_push_test_changed_title", "notif_push_test_changed_body"),
  sessionDue: aboutSubject("notif_push_due_title", "notif_push_due_body"),
  sessionDueChild: ({ subject }, x) => text("notif_push_due_child_title", "notif_push_due_child_body")(x, { subject }),
  sessionMissed: aboutSubject("notif_push_missed_title", "notif_push_missed_body"),
  sessionCompleted: (c, x) => text("notif_push_completed_title", "notif_push_completed_body")(x, { child: c.childName, subject: c.subject, score: x.percent(c.scorePercent) }),
  portionCompleted: (c, x) => text("notif_push_portion_title", "notif_push_portion_body")(x, { child: c.childName, subject: c.subject, mastery: x.percent(c.masteryPercent) }),
  strategySwitched: (c, x) => text("notif_push_strategy_title", "notif_push_strategy_body")(x, { child: c.childName, subject: c.subject, strategy: strategyName(c.strategy, x) }),
  strategySwitchSuggested: (c, x) => text("notif_push_suggested_title", "notif_push_suggested_body")(x, { child: c.childName, subject: c.subject, strategy: strategyName(c.strategy, x) }),
  notEnoughTime: aboutSubject("notif_push_not_enough_title", "notif_push_not_enough_body"),
};

export const renderPush = <T extends keyof PushContents>(type: T, content: PushContents[T], to: { brandId: string; language: string }): PushText => PUSHES[type](content, textsIn(to.language));
