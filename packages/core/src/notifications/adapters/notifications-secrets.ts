import { z } from "zod";
import type { SesSettings } from "./outbound/email-sender/ses-email-sender.js";
import type { ServiceAccount } from "./outbound/push-sender/google-access.js";
import { type NotificationsSenders, readNotificationsSenders } from "./notifications-senders.js";

/** What every app needs. */
export interface NotificationsSecrets {
  /** Hashes blocked addresses and signs unsubscribe links. */
  hashKey: Buffer;
  /** The SNS topics whose messages are accepted. Empty: every report is refused. */
  feedbackTopics: readonly string[];
}

/** What only the worker needs. */
export interface SendingSettings {
  senders: NotificationsSenders;
  /** Null: development, prints instead of sending. */
  ses: SesSettings | null;
  /** By brand. */
  push: ReadonlyMap<string, ServiceAccount>;
  switchedOff: readonly string[];
}

const list = (text: string | undefined): string[] => (text ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/** Errors name the variable, never its value. */
export function readNotificationsSecrets(env: NodeJS.ProcessEnv): NotificationsSecrets {
  const hashKey = Buffer.from(env.NOTIFICATIONS_HASH_KEY ?? "", "base64");
  if (hashKey.length !== 32) throw new Error("NOTIFICATIONS_HASH_KEY is missing or not 32 bytes in base64");
  const feedbackTopics = list(env.NOTIFICATIONS_FEEDBACK_TOPICS);
  if (feedbackTopics.some((t) => !/^arn:aws:sns:[a-z0-9-]+:\d{12}:\S+$/.test(t))) throw new Error("NOTIFICATIONS_FEEDBACK_TOPICS must list SNS topic ARNs");
  return { hashKey, feedbackTopics };
}

const Firebase = z.record(
  z.string(),
  z.object({ project_id: z.string().min(1), client_email: z.string().min(1), private_key: z.string().min(1) }).transform((a): ServiceAccount => ({ projectId: a.project_id, clientEmail: a.client_email, privateKey: a.private_key })),
);

export function readSendingSettings(env: NodeJS.ProcessEnv): SendingSettings {
  const mode = env.NOTIFICATIONS_EMAIL_MODE;
  if (mode !== "send" && mode !== "log") throw new Error('NOTIFICATIONS_EMAIL_MODE must be "send" or "log"');
  const region = env.NOTIFICATIONS_SES_REGION;
  const configurationSet = env.NOTIFICATIONS_SES_CONFIGURATION_SET;
  if (mode === "send" && (!region || !configurationSet)) throw new Error("NOTIFICATIONS_SES_REGION and NOTIFICATIONS_SES_CONFIGURATION_SET are needed to send email");
  // Without a topic no unknown outcome could ever be settled.
  if (mode === "send" && list(env.NOTIFICATIONS_FEEDBACK_TOPICS).length === 0) throw new Error("NOTIFICATIONS_FEEDBACK_TOPICS is needed to send email");
  return {
    senders: readNotificationsSenders(env),
    ses: mode === "send" ? { region: region as string, configurationSet: configurationSet as string } : null,
    push: readFirebaseAccounts(env.NOTIFICATIONS_FIREBASE_ACCOUNTS),
    switchedOff: list(env.NOTIFICATIONS_SWITCHED_OFF),
  };
}

function readFirebaseAccounts(text: string | undefined): ReadonlyMap<string, ServiceAccount> {
  if (!text) return new Map();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("NOTIFICATIONS_FIREBASE_ACCOUNTS is not JSON");
  }
  const parsed = Firebase.safeParse(raw);
  if (!parsed.success) throw new Error(`NOTIFICATIONS_FIREBASE_ACCOUNTS: check ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  return new Map(Object.entries(parsed.data));
}
