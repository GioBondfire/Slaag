import { notificationsSchema } from "@slaag/db";
import { and, eq, inArray, sql } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { NotificationsRepositories } from "../../../application/ports/repositories.js";
import type { BlockedAddress } from "../../../domain/email-addresses/blocked-address.js";
import type { Mute } from "../../../domain/preferences/notification-preferences.js";
import type { PushRegistration } from "../../../domain/push/push-registration.js";

const { mutedAlerts: m, pushRegistrations: p, blockedAddresses: b, deletedAccounts: a, departures: d } = notificationsSchema;

/** A primary key can't hold null. */
const EVERY_BRAND = "*";

/** One holder at a time until the transaction ends, also where there is no row to lock yet. */
const lockKey = (tx: Db, key: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);

export function settingsRepositories(tx: Db): Pick<NotificationsRepositories, "mutes" | "registrations" | "blockedAddresses" | "deletedAccounts" | "departures"> {
  const isMute = (x: Mute) => and(eq(m.userId, x.userId), eq(m.brandId, x.brandId), eq(m.alertType, x.alertType), eq(m.channel, x.channel));
  return {
    mutes: {
      ofUsers: async (userIds, brandId) => (userIds.length === 0 ? [] : ((await tx.select().from(m).where(and(inArray(m.userId, [...userIds]), eq(m.brandId, brandId)))) as Mute[])),
      add: async (mute) => void (await tx.insert(m).values(mute).onConflictDoNothing()),
      remove: async (mute) => void (await tx.delete(m).where(isMute(mute))),
      removeUser: async (userId, brandId) => void (await tx.delete(m).where(and(eq(m.userId, userId), brandId === undefined ? undefined : eq(m.brandId, brandId)))),
    },
    registrations: {
      find: async (id) => (await tx.select().from(p).where(eq(p.id, id)))[0] as PushRegistration | undefined,
      ofUsers: async (userIds, brandId) =>
        userIds.length === 0 ? [] : ((await tx.select().from(p).where(and(inArray(p.userId, [...userIds]), eq(p.brandId, brandId))).orderBy(p.id)) as PushRegistration[]),
      async register(registration, previousToken) {
        const { installationId, brandId, token, allowed, viaKind, viaId, refreshedAt } = registration;
        // Siblings opening the app at once would each update the other's row.
        await lockKey(tx, `notifications:installation:${brandId}:${installationId}`);
        // The token and the phone's permission belong to the installation, not to one User (N33). The
        // installation ID alone proves nothing: with it, anyone could draw another User's pushes to themselves.
        const known = previousToken === null ? [token] : [token, previousToken];
        await tx.update(p).set({ token, allowed }).where(and(eq(p.installationId, installationId), eq(p.brandId, brandId), inArray(p.token, known)));
        await tx
          .insert(p)
          .values(registration)
          .onConflictDoUpdate({ target: [p.installationId, p.userId, p.brandId], set: { token, allowed, viaKind, viaId, refreshedAt } });
      },
      remove: async (installationId, userId, brandId) => void (await tx.delete(p).where(and(eq(p.installationId, installationId), eq(p.userId, userId), eq(p.brandId, brandId)))),
      removeById: async (id) => void (await tx.delete(p).where(eq(p.id, id))),
      removeByDevice: async (deviceId) => void (await tx.delete(p).where(and(eq(p.viaKind, "linkedDevice"), eq(p.viaId, deviceId)))),
      removeByToken: async (token) => void (await tx.delete(p).where(eq(p.token, token))),
      removeUser: async (userId, brandId) => void (await tx.delete(p).where(and(eq(p.userId, userId), brandId === undefined ? undefined : eq(p.brandId, brandId)))),
    },
    blockedAddresses: {
      find: async (hash) => (await tx.select().from(b).where(eq(b.addressHash, hash)))[0] as BlockedAddress | undefined,
      // `blocked` in one statement: it works on the row as it is once the lock is held, not as it was read.
      block: async (addressHash, reason, at) =>
        void (await tx
          .insert(b)
          .values({ addressHash, reason, since: at, lastReportedAt: at })
          .onConflictDoUpdate({
            target: b.addressHash,
            set: {
              reason: sql`case when ${b.reason} = 'doesNotExist' then ${b.reason} else excluded.reason end`,
              since: sql`least(${b.since}, excluded.since)`,
              lastReportedAt: sql`greatest(${b.lastReportedAt}, excluded.last_reported_at)`,
            },
          })),
      remove: async (hash) => (await tx.delete(b).where(eq(b.addressHash, hash)).returning({ hash: b.addressHash })).length > 0,
    },
    departures: {
      lock: async (userId) => void (await lockKey(tx, `notifications:user:${userId}`)),
      mark: async (userId, brandId, mark, at) =>
        void (await tx.insert(d).values({ userId, brandId: brandId ?? EVERY_BRAND, mark, departedAt: at }).onConflictDoUpdate({ target: [d.userId, d.brandId], set: { mark, departedAt: at } })),
      marksOf: async (userId, brandId) => (await tx.select({ mark: d.mark }).from(d).where(and(eq(d.userId, userId), inArray(d.brandId, [brandId, EVERY_BRAND])))).map((r) => r.mark),
    },
    deletedAccounts: {
      lock: async (accountId, brandId) => void (await lockKey(tx, `notifications:account:${brandId}:${accountId}`)),
      isDeleted: async (accountId, brandId) => (await tx.select({ at: a.deletedAt }).from(a).where(and(eq(a.accountId, accountId), eq(a.brandId, brandId)))).length > 0,
      mark: async (accountId, brandId, at) => void (await tx.insert(a).values({ accountId, brandId, deletedAt: at }).onConflictDoNothing()),
    },
  };
}
