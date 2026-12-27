import { DrizzleUnitOfWork } from "../../shared/adapters/drizzle/drizzle-unit-of-work.js";
import type { Db } from "../../shared/adapters/drizzle/types.js";
import { systemClock } from "../../shared/adapters/system-clock.js";
import { randomIds } from "../../shared/kernel/ids.js";
import { mathRandom } from "../../shared/kernel/random.js";
import type { Clock } from "../../shared/ports/clock.js";
import type { NotificationsAdapters } from "../application/deps.js";
import type { AccountReads } from "../application/ports/account-reads.js";
import type { BillingReads } from "../application/ports/billing-reads.js";
import type { EmailSender } from "../application/ports/email-sender.js";
import type { IdentityReads } from "../application/ports/identity-reads.js";
import type { NotificationsLog } from "../application/ports/operations.js";
import type { PrepReads } from "../application/ports/prep-reads.js";
import type { PushSender } from "../application/ports/push-sender.js";
import type { SourceContext } from "../domain/catalogue/alert-catalogue.js";
import { notificationsEventOrderKey } from "../domain/contract/events.js";
import type { NotificationsSecrets, SendingSettings } from "./notifications-secrets.js";
import { HmacAddressHasher } from "./outbound/crypto/hmac-address-hasher.js";
import { HmacUnsubscribeTokens } from "./outbound/crypto/hmac-unsubscribe-tokens.js";
import { notificationsRepositories } from "./outbound/drizzle-repositories/index.js";
import { SesFeedbackTranslator } from "./outbound/email-feedback/ses-feedback-translator.js";
import { consoleLog, logMetrics, steadyClock, switchesFrom } from "./outbound/operations.js";
import { unconfiguredAccountReads, unconfiguredBillingReads, unconfiguredPrepReads } from "./outbound/reads/unconfigured-reads.js";

const notForThisApp = (): never => {
  throw new Error("only the worker sends messages");
};

/**
 * All of Notifications' real adapters. Only the worker passes `sending`: the web app and the back
 * office then load neither the providers' libraries nor the templates.
 */
export async function createNotificationsAdapters(options: {
  db: Db;
  secrets: NotificationsSecrets;
  identity: IdentityReads;
  account?: AccountReads;
  prep?: PrepReads;
  billing?: BillingReads;
  sending?: SendingSettings;
  /** Instead of the real providers and clock, in tests. */
  emailSender?: EmailSender;
  pushSender?: PushSender;
  clock?: Clock;
  log?: NotificationsLog;
}): Promise<NotificationsAdapters> {
  const { db, secrets, identity, account, prep, billing, sending } = options;
  const available = new Set<SourceContext>(["identity"]);
  if (account) available.add("account");
  if (prep) available.add("prep");
  if (billing) available.add("billing");
  return {
    uow: new DrizzleUnitOfWork(db, (tx) => ({ notifications: notificationsRepositories(tx) }), "notifications", notificationsEventOrderKey),
    clock: options.clock ?? systemClock,
    steadyClock,
    ids: randomIds,
    random: mathRandom,
    identity,
    account: account ?? unconfiguredAccountReads,
    prep: prep ?? unconfiguredPrepReads,
    billing: billing ?? unconfiguredBillingReads,
    available,
    feedback: new SesFeedbackTranslator(secrets.feedbackTopics),
    addressHasher: new HmacAddressHasher(secrets.hashKey),
    unsubscribeTokens: new HmacUnsubscribeTokens(secrets.hashKey),
    switches: switchesFrom(sending?.switchedOff ?? []),
    metrics: logMetrics((line) => console.log(line)),
    log: options.log ?? consoleLog,
    ...(sending ? await sendingAdapters(sending, options) : { emailSender: { send: notForThisApp, health: notForThisApp }, pushSender: { send: notForThisApp, health: notForThisApp }, renderer: { email: notForThisApp, push: notForThisApp }, sites: { originOf: notForThisApp } }),
  };
}

async function sendingAdapters({ senders, ses, push }: SendingSettings, given: { emailSender?: EmailSender; pushSender?: PushSender }): Promise<Pick<NotificationsAdapters, "emailSender" | "pushSender" | "renderer" | "sites">> {
  const { templateRenderer } = await import("./outbound/message-renderer/template-renderer.js");
  return { emailSender: given.emailSender ?? (await emailSender()), pushSender: given.pushSender ?? (await pushSender()), renderer: templateRenderer, sites: senders };

  async function emailSender(): Promise<EmailSender> {
    if (ses) return new (await import("./outbound/email-sender/ses-email-sender.js")).SesEmailSender(ses, senders, steadyClock);
    return (await import("./outbound/email-sender/log-email-sender.js")).logEmailSender((line) => console.log(line));
  }
  async function pushSender(): Promise<PushSender> {
    return new (await import("./outbound/push-sender/fcm-push-sender.js")).FcmPushSender(push, steadyClock);
  }
}
