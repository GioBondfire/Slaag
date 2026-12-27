import { randomBytes } from "node:crypto";
import { FixedClock, InMemoryTables, SequenceRandom, SerialUnitOfWork } from "../../shared/adapters/fakes/index.js";
import { type Actor, type ChildActor, type ParentActor, SYSTEM, type UserId } from "../../shared/kernel/actor.js";
import { sequentialIds } from "../../shared/kernel/ids.js";
import { HmacAddressHasher } from "../adapters/outbound/crypto/hmac-address-hasher.js";
import { HmacUnsubscribeTokens } from "../adapters/outbound/crypto/hmac-unsubscribe-tokens.js";
import {
  FakeAccountReads,
  FakeBillingReads,
  FakeEmailSender,
  FakeFeedbackTranslator,
  FakeIdentityReads,
  FakePrepReads,
  FakePushSender,
  FakeSteadyClock,
  FakeSwitches,
  inMemoryNotificationsRepositories,
  plainRenderer,
  RecordingOperations,
} from "../adapters/outbound/fakes/index.js";
import type { NotificationsAdapters } from "../application/deps.js";
import { createNotificationsApplication } from "../application/notifications-application.js";
import type { NotificationsRepositories } from "../application/ports/repositories.js";
import type { NoticeableEvents, NoticeableEventType } from "../domain/catalogue/event-triggers.js";
import { LANES } from "../domain/contract/alert-types.js";

export const BRAND = "slaag";
export const ACCOUNT = "acc_1";
export const OWNER = "user_owner" as UserId;
export const PARTNER = "user_partner" as UserId;
export const CHILD = "user_child" as UserId;
export const system = SYSTEM("test");
export const admin: Actor = { kind: "staff", userId: "user_admin" as UserId, permissions: ["system_administrator"] };
export const parent = (userId: UserId = OWNER, over: Partial<ParentActor> = {}): ParentActor => ({
  kind: "parent",
  userId,
  accountId: ACCOUNT,
  brandId: BRAND,
  owner: userId === OWNER,
  signInId: `sign-in-${userId}`,
  authenticatedAt: new Date("2027-01-10T07:00:00Z"),
  method: "password",
  app: "android",
  children: [CHILD],
  ...over,
});
export const childOn = (deviceId: string, userId: UserId = CHILD): ChildActor => ({ kind: "child", userId, accountId: ACCOUNT, brandId: BRAND, via: { method: "linkedDevice", deviceId } });
export const about = { childId: CHILD, accountId: ACCOUNT, brandId: BRAND };
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Notifications on fakes, with one family: an owner, a partner and a child. */
export function notificationsHarness(over: Partial<NotificationsAdapters> = {}) {
  const clock = new FixedClock();
  const tables = new InMemoryTables();
  const uow = new SerialUnitOfWork<{ notifications: NotificationsRepositories }>(tables, (t) => ({ notifications: inMemoryNotificationsRepositories(t) }));
  const key = randomBytes(32);
  const fakes = {
    identity: new FakeIdentityReads(),
    account: new FakeAccountReads(),
    prep: new FakePrepReads(),
    billing: new FakeBillingReads(),
    email: new FakeEmailSender(),
    push: new FakePushSender(),
    steadyClock: new FakeSteadyClock(),
    switches: new FakeSwitches(),
    operations: new RecordingOperations(),
  };
  const deps: NotificationsAdapters = {
    uow,
    clock,
    steadyClock: fakes.steadyClock,
    ids: sequentialIds(),
    random: new SequenceRandom([0]),
    identity: fakes.identity,
    account: fakes.account,
    prep: fakes.prep,
    billing: fakes.billing,
    available: new Set(["identity", "account", "prep", "billing"]),
    emailSender: fakes.email,
    pushSender: fakes.push,
    feedback: new FakeFeedbackTranslator(),
    renderer: plainRenderer,
    addressHasher: new HmacAddressHasher(key),
    unsubscribeTokens: new HmacUnsubscribeTokens(key),
    sites: { originOf: (brandId) => (brandId === null ? "https://office.test" : `https://${brandId}.test`) },
    switches: fakes.switches,
    metrics: fakes.operations,
    log: fakes.operations,
    ...over,
  };
  const app = createNotificationsApplication(deps);
  fakes.account.families.push({ accountId: ACCOUNT, brandId: BRAND, owner: OWNER, parents: [OWNER, PARTNER], children: [CHILD], language: "af" });
  fakes.account.names.set(CHILD, "Anja");
  fakes.identity.addresses.set(OWNER, { address: "owner@example.test", proven: true });
  fakes.identity.addresses.set(PARTNER, { address: "partner@example.test", proven: true });
  const session = (over: object = {}) => ({ subject: "Wiskunde", scheduledAt: clock.now(), completed: null, dueRevision: 1, ...over });
  const test = { subject: "Wiskunde", title: "Toets 1", date: "2027-02-01" };

  let events = 0;
  const t = {
    ...fakes,
    app,
    deps,
    clock,
    outbox: uow.outbox,
    session,
    test,
    /** An event through the use case the relay calls. */
    async happened<T extends NoticeableEventType>(type: T, payload: NoticeableEvents[T], { eventId = `e${++events}`, occurredAt = clock.now() } = {}) {
      await app.forWorker.recordNotice({ actor: system, type, event: { eventId, occurredAt, payload } });
    },
    plan: () => app.forWorker.planDueNotices({ actor: system }),
    /** One round of planning and of every lane. */
    async work() {
      await t.plan();
      for (const lane of LANES) await app.forWorker.sendDueDeliveries({ actor: system, lane });
    },
    settle: () => app.forWorker.resolveUnconfirmed({ actor: system }),
    async report(...reports: Parameters<typeof FakeFeedbackTranslator.raw>[0]) {
      return app.forEmailLinks.receiveFeedback(FakeFeedbackTranslator.raw(reports));
    },
    notices: () => tables.table<import("../domain/notices/notice.js").NoticeState>("Notice"),
    allNotices: () => [...t.notices().values()].map((r) => r.state),
    deliveries: () => [...tables.table<import("../domain/deliveries/delivery.js").DeliveryState>("Delivery").values()].map((r) => r.state),
    states: () => t.deliveries().map((d) => (d.dropReason ? `${d.state}:${d.dropReason}` : d.state)),
    leftOut: () => [...tables.table<{ userId: string | null; channel: string | null; reason: string }>("PlanningOmission").values()].map(({ state: o }) => `${o.userId}:${o.channel}:${o.reason}`),
    async phone(actor: Actor, installationId = `phone-${"userId" in actor ? actor.userId : ""}`, token = `token-${installationId}`, allowed = true, previousToken?: string) {
      return app.forDevices.registerPush({ actor, installationId, token, allowed, ...(previousToken ? { previousToken } : {}) });
    },
    /** Identity holds an email, as after a sign-up. */
    hold(id: string, kind: "verifyEmail" | "resetPassword" | "accountDeleted" = "verifyEmail", recipient = `${id}@example.test`) {
      fakes.identity.held.set(id, { send: true, kind, recipient, link: kind === "accountDeleted" ? null : `https://slaag.test/x#token=${id}-secret`, brandId: BRAND, language: "en" } as never);
    },
    /** One billing notice, planned and ready to send. */
    async billingNotice(kind: "paymentOverdue" | "feeChanging" | "subscriptionReactivated" = "paymentOverdue", noticeId = "bn_1", more: object = {}) {
      await t.happened("BillingNoticeDue", { noticeId, accountId: ACCOUNT, brandId: BRAND, kind, ...(kind === "feeChanging" ? { amountCents: 14900, effectiveOn: "2027-03-01" } : {}), ...more });
    },
  };
  return t;
}
export type NotificationsHarness = ReturnType<typeof notificationsHarness>;
