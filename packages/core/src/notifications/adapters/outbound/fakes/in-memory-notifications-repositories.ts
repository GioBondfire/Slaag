import { InMemoryAggregateTable, type InMemoryTables } from "../../../../shared/adapters/fakes/in-memory-tables.js";
import type { FeedbackEntry, HistoryEntry, NotificationsRepositories, PageCursor, PlanningOmission, StaffAction } from "../../../application/ports/repositories.js";
import type { Lane } from "../../../domain/contract/alert-types.js";
import { Delivery, type DeliveryState } from "../../../domain/deliveries/delivery.js";
import { type BlockedAddress, blocked as mergeBlock } from "../../../domain/email-addresses/blocked-address.js";
import { FEEDBACK_EFFECT } from "../../../domain/email-addresses/feedback-rule.js";
import { Notice, type NoticeState } from "../../../domain/notices/notice.js";
import type { Mute } from "../../../domain/preferences/notification-preferences.js";
import type { PushRegistration } from "../../../domain/push/push-registration.js";

type StoredFeedback = FeedbackEntry & { receivedAt: number; processedAt: Date | null };

/** Notifications' repositories in memory. Locks need nothing: the fake unit of work runs one at a time. */
export function inMemoryNotificationsRepositories(tables: InMemoryTables): NotificationsRepositories {
  const notices = new InMemoryAggregateTable<NoticeState, Notice>(tables, "Notice", Notice.restore);
  const deliveries = new InMemoryAggregateTable<DeliveryState, Delivery>(tables, "Delivery", Delivery.restore);
  const plain = <T>(name: string) => {
    const rows = tables.table<T>(name);
    return {
      get: (id: string) => structuredClone(rows.get(id)?.state),
      all: () => [...rows.values()].map((r) => structuredClone(r.state)),
      set: (id: string, state: T) => void rows.set(id, { revision: 1, state: structuredClone(state) }),
      deleteWhere(test: (state: T) => boolean): number {
        const gone = [...rows].filter(([, r]) => test(r.state)).map(([id]) => id);
        for (const id of gone) rows.delete(id);
        return gone.length;
      },
    };
  };
  const omissions = plain<PlanningOmission>("PlanningOmission");
  const actions = plain<StaffAction>("StaffAction");
  const mutes = plain<Mute>("Mute");
  const phones = plain<PushRegistration>("PushRegistration");
  const blocked = plain<BlockedAddress>("BlockedAddress");
  const deleted = plain<{ at: Date }>("DeletedAccount");
  const departures = plain<{ userId: string; brandId: string | null; mark: string; at: Date }>("Departure");
  const feedback = plain<StoredFeedback>("Feedback");
  const muteId = (m: Mute) => [m.userId, m.brandId, m.alertType, m.channel].join("|");

  const due = async (test: (d: DeliveryState) => boolean, limit: number) =>
    (await deliveries.filter(test))
      .map((d) => ({ d, s: d.snapshot() }))
      .sort((a, b) => a.s.rank - b.s.rank || a.s.nextAttemptAt.getTime() - b.s.nextAttemptAt.getTime())
      .slice(0, limit)
      .map(({ d }) => d);

  const eraseDeliveries = (test: (d: DeliveryState) => boolean) => {
    const ids = new Set(deliveries.states().filter(test).map((d) => d.id));
    actions.deleteWhere((a) => a.deliveryId !== null && ids.has(a.deliveryId));
    plain<DeliveryState>("Delivery").deleteWhere(test);
  };
  const eraseNotices = (test: (n: NoticeState) => boolean) => {
    const ids = new Set(notices.states().filter(test).map((n) => n.id));
    eraseDeliveries((d) => ids.has(d.noticeId));
    omissions.deleteWhere((o) => ids.has(o.noticeId));
    return plain<NoticeState>("Notice").deleteWhere(test);
  };

  const page = (test: (e: HistoryEntry) => boolean, { before, limit }: { before: PageCursor | null; limit: number }): HistoryEntry[] =>
    structuredClone(notices.states())
      .map((notice): HistoryEntry => {
        const mine = structuredClone(deliveries.states().filter((d) => d.noticeId === notice.id));
        return { notice, deliveries: mine, omissions: omissions.all().filter((o) => o.noticeId === notice.id), staffActions: actions.all().filter((a) => mine.some((d) => d.id === a.deliveryId)) };
      })
      .filter(test)
      .sort((a, b) => b.notice.createdAt.getTime() - a.notice.createdAt.getTime() || (a.notice.id < b.notice.id ? 1 : -1))
      .filter(({ notice: n }) => !before || n.createdAt < before.createdAt || (n.createdAt.getTime() === before.createdAt.getTime() && n.id < before.id))
      .slice(0, limit);

  return {
    notices: {
      async add(notice) {
        const { sourceKey } = notice.snapshot();
        if (notices.states().some((n) => n.sourceKey === sourceKey)) return false;
        await notices.save(notice);
        return true;
      },
      find: (id) => notices.find(id),
      lock: (id) => notices.find(id),
      save: (n) => notices.save(n),
      idsToPlan: async (now, limit) =>
        notices
          .states()
          .filter((n) => n.state === "waiting" && n.planAt <= now)
          .sort((a, b) => a.planAt.getTime() - b.planAt.getTime())
          .slice(0, limit)
          .map((n) => n.id),
      findByHeldDelivery: async (heldId, type) => (await notices.filter((n) => n.subject.heldDeliveryId === heldId && n.alertType === type))[0],
    },
    deliveries: {
      async add(delivery) {
        const key = (d: DeliveryState) => [d.noticeId, d.recipientKind, d.recipientRef, d.channel, d.pushRegistrationId].join("|");
        const mine = key(delivery.snapshot());
        if (deliveries.states().some((d) => key(d) === mine)) return false;
        await deliveries.save(delivery);
        return true;
      },
      find: (id) => deliveries.find(id),
      lock: (id) => deliveries.find(id),
      save: (d) => deliveries.save(d),
      ofNotice: (noticeId) => deliveries.filter((d) => d.noticeId === noticeId),
      lockDue: (lane, now, limit) => due((d) => d.state === "pending" && d.lane === lane && d.nextAttemptAt <= now, limit),
      lockEndedLeases: (now, limit) => due((d) => (d.state === "preparing" || d.state === "dispatching") && d.leaseUntil !== null && d.leaseUntil <= now, limit),
      lockWaitedOut: (now, limit) => due((d) => d.state === "unconfirmed" && d.nextAttemptAt <= now, limit),
      withUnfinishedAddress: async (types, limit) =>
        deliveries
          .states()
          .filter((d) => types.includes(d.alertType) && ["sent", "failed", "dropped"].includes(d.state) && d.addressFinishedAt === null)
          .slice(0, limit)
          .map((d) => d.id),
      async oldestDue(now) {
        const oldest: Partial<Record<Lane, Date>> = {};
        for (const d of deliveries.states()) {
          if (d.state === "pending" && d.nextAttemptAt <= now && !(oldest[d.lane] && (oldest[d.lane] as Date) <= d.nextAttemptAt)) oldest[d.lane] = d.nextAttemptAt;
        }
        return oldest;
      },
    },
    omissions: { add: async (o) => omissions.set(crypto.randomUUID(), o) },
    deletedAccounts: {
      lock: async () => {},
      isDeleted: async (accountId, brandId) => deleted.get(`${accountId}|${brandId}`) !== undefined,
      mark: async (accountId, brandId, at) => {
        if (!deleted.get(`${accountId}|${brandId}`)) deleted.set(`${accountId}|${brandId}`, { at });
      },
    },
    departures: {
      lock: async () => {},
      mark: async (userId, brandId, mark, at) => departures.set(`${userId}|${brandId}`, { userId, brandId, mark, at }),
      marksOf: async (userId, brandId) => departures.all().filter((d) => d.userId === userId && (d.brandId === null || d.brandId === brandId)).map((d) => d.mark),
    },
    mutes: {
      ofUsers: async (userIds, brandId) => mutes.all().filter((m) => userIds.includes(m.userId) && m.brandId === brandId),
      add: async (m) => mutes.set(muteId(m), m),
      remove: async (m) => void mutes.deleteWhere((x) => muteId(x) === muteId(m)),
      removeUser: async (userId, brandId) => void mutes.deleteWhere((m) => m.userId === userId && (brandId === undefined || m.brandId === brandId)),
    },
    registrations: {
      find: async (id) => phones.get(id),
      ofUsers: async (userIds, brandId) => phones.all().filter((p) => userIds.includes(p.userId) && p.brandId === brandId),
      async register(r, previousToken) {
        const follows = (p: PushRegistration) => p.installationId === r.installationId && p.brandId === r.brandId && (p.token === r.token || p.token === previousToken);
        for (const p of phones.all()) if (follows(p)) phones.set(p.id, { ...p, token: r.token, allowed: r.allowed });
        const mine = phones.all().find((p) => p.installationId === r.installationId && p.userId === r.userId && p.brandId === r.brandId);
        const id = mine?.id ?? r.id;
        phones.set(id, { ...r, id });
      },
      remove: async (installationId, userId, brandId) => void phones.deleteWhere((p) => p.installationId === installationId && p.userId === userId && p.brandId === brandId),
      removeById: async (id) => void phones.deleteWhere((p) => p.id === id),
      removeByDevice: async (deviceId) => void phones.deleteWhere((p) => p.viaKind === "linkedDevice" && p.viaId === deviceId),
      removeByToken: async (token) => void phones.deleteWhere((p) => p.token === token),
      removeUser: async (userId, brandId) => void phones.deleteWhere((p) => p.userId === userId && (brandId === undefined || p.brandId === brandId)),
    },
    blockedAddresses: {
      find: async (hash) => blocked.get(hash),
      block: async (hash, reason, at) => blocked.set(hash, mergeBlock(blocked.get(hash), hash, reason, at)),
      remove: async (hash) => blocked.deleteWhere((a) => a.addressHash === hash) > 0,
    },
    feedback: {
      async add(entry) {
        if (!feedback.get(entry.reportId)) feedback.set(entry.reportId, { ...entry, receivedAt: feedback.all().length, processedAt: null });
      },
      lockUnprocessed: async (limit) =>
        feedback
          .all()
          .filter((f) => f.processedAt === null)
          .sort((a, b) => a.receivedAt - b.receivedAt)
          .slice(0, limit)
          .map(({ receivedAt: _r, processedAt: _p, ...entry }) => entry),
      markProcessed: async (reportId, at) => {
        const entry = feedback.get(reportId);
        if (entry) feedback.set(reportId, { ...entry, processedAt: at });
      },
      acceptanceOf: async (deliveryId) => {
        const [first] = feedback
          .all()
          .filter((f) => f.deliveryId === deliveryId && FEEDBACK_EFFECT[f.kind].accepted)
          .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
        return first ? { at: first.occurredAt, attempt: first.attempt } : null;
      },
    },
    staffActions: { add: async (a) => actions.set(a.id, a) },
    erase: {
      account: async (accountId, brandId) => void eraseNotices((n) => n.accountId === accountId && n.brandId === brandId),
      async user(userId) {
        eraseNotices((n) => n.subject.childId === userId);
        eraseDeliveries((d) => d.recipientKind === "user" && d.recipientRef === userId);
        actions.deleteWhere((a) => a.userId === userId);
        omissions.deleteWhere((o) => o.userId === userId);
      },
    },
    records: {
      history: async (accountId, options) => page((e) => e.notice.accountId === accountId, options),
      withProblems: async (types, options) =>
        page(
          (e) =>
            types.includes(e.notice.alertType) &&
            (e.notice.dropReason === "stale" ||
              e.notice.deadline !== null ||
              e.deliveries.some((d) => d.state === "failed" || d.notDeliveredAt !== null || ["stale", "blockedAddress", "noAddress", "switchedOff"].includes(d.dropReason ?? "")) ||
              e.omissions.some((o) => o.reason === "nobody")),
          options,
        ),
      purge: async (cutoffs, billingTypes) => ({
        notices: eraseOld(cutoffs.records, cutoffs.billingRecords, billingTypes),
        staffActions: actions.deleteWhere((a) => a.at < cutoffs.staffActions),
        feedbackReports: feedback.deleteWhere((f) => f.processedAt !== null && f.processedAt < cutoffs.feedbackReports),
        deletedAccountMarkers: deleted.deleteWhere((d) => d.at < cutoffs.deletedAccountMarkers),
        registrations: phones.deleteWhere((p) => p.refreshedAt < cutoffs.unusedRegistrations),
        blockedAddresses: blocked.deleteWhere((b) => b.lastReportedAt < cutoffs.blockedAddresses),
        departures: departures.deleteWhere((d) => d.at < cutoffs.departures),
      }),
    },
  };

  /** Staff actions outlive the notice. */
  function eraseOld(records: Date, billingRecords: Date, billingTypes: readonly string[]): number {
    const old = (n: NoticeState) => n.state !== "waiting" && n.dueAt < (billingTypes.includes(n.alertType) ? billingRecords : records);
    const ids = new Set(notices.states().filter(old).map((n) => n.id));
    plain<DeliveryState>("Delivery").deleteWhere((d) => ids.has(d.noticeId));
    omissions.deleteWhere((o) => ids.has(o.noticeId));
    return plain<NoticeState>("Notice").deleteWhere(old);
  }
}
