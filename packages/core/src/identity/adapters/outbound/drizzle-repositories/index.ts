import { identitySchema } from "@slaag/db";
import { and, desc, eq, inArray, isNull, lt, ne, sql } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { StaffPermission, UserId } from "../../../../shared/kernel/actor.js";
import { ConcurrencyConflict } from "../../../../shared/kernel/errors.js";
import { DrizzleUsageRefunds } from "../../../../usage-limits/drizzle-usage-limits.js";
import type {
  DeviceLinkCodes,
  EmailDeliveries,
  EmailDelivery,
  EmailKind,
  ErasureRuns,
  IdentityRepositories,
  LinkedDevices,
  SignInChallenges,
  Users,
} from "../../../application/ports/repositories.js";
import { DeviceLinkCode, type DeviceLinkCodeState } from "../../../domain/devices/device-link-code.js";
import { LinkedDevice, type LinkedDeviceState } from "../../../domain/devices/linked-device.js";
import { User, type UserState } from "../../../domain/users/user.js";

const { users: u, deviceLinkCodes: c, linkedDevices: d, deletedLinks, signInChallenges: ch, pendingEmailDeliveries: e, erasureRuns: r, staffPermissionChanges } = identitySchema;

/** Identity's repositories on one transaction (or, for reads, the pool). */
export function identityRepositories(tx: Db): IdentityRepositories {
  return {
    users: users(tx),
    linkCodes: linkCodes(tx),
    devices: devices(tx),
    challenges: challenges(tx),
    emailDeliveries: emailDeliveries(tx),
    erasureRuns: erasureRuns(tx),
    permissionChanges: {
      add: async (x) => void (await tx.insert(staffPermissionChanges).values({ ...x, before: [...x.before], after: [...x.after] })),
    },
    usage: new DrizzleUsageRefunds(tx),
  };
}

/** Insert at revision 0, else update only the revision that was loaded. */
async function saved(kind: string, a: { id: string; storedRevision: number; markSaved(r: number): void }, rows: Promise<unknown[]>): Promise<void> {
  if ((await rows).length === 0) throw new ConcurrencyConflict(kind, a.id, a.storedRevision, undefined);
  a.markSaved(a.storedRevision + 1);
}

const toUser = ({ revision, ...row }: typeof u.$inferSelect): User =>
  User.restore({ ...row, id: row.id as UserId, staffPermissions: row.staffPermissions as StaffPermission[] } satisfies UserState, revision);

function users(tx: Db): Users {
  const first = (rows: (typeof u.$inferSelect)[]) => (rows[0] ? toUser(rows[0]) : undefined);
  return {
    find: async (id) => first(await tx.select().from(u).where(eq(u.id, id))),
    findByProfile: async (ref) => first(await tx.select().from(u).where(eq(u.signInProfileRef, ref))),
    lock: async (id) => first(await tx.select().from(u).where(eq(u.id, id)).for("update")),
    async save(user) {
      const row = { ...user.snapshot(), revision: user.storedRevision + 1 };
      await saved(
        "User",
        user,
        user.storedRevision === 0
          ? tx.insert(u).values(row).onConflictDoNothing({ target: u.id }).returning({ id: u.id })
          : tx.update(u).set(row).where(and(eq(u.id, user.id), eq(u.revision, user.storedRevision))).returning({ id: u.id }),
      );
    },
    async addIfNew(user) {
      const rows = await tx.insert(u).values({ ...user.snapshot(), revision: 1 }).onConflictDoNothing({ target: u.signInProfileRef }).returning({ id: u.id });
      if (rows.length > 0) user.markSaved(1);
      return rows.length > 0;
    },
    lockStaffPermissions: async () => void (await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('identity:staff-permissions', 0))`)),
    async countActiveAdministrators(except) {
      const [row] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(u)
        .where(and(sql`'system_administrator' = any(${u.staffPermissions})`, sql`${u.backOfficeActivatedAt} is not null`, isNull(u.erasedAt), except ? ne(u.id, except) : undefined));
      return row?.n ?? 0;
    },
    activeStaffWith: async (permission) =>
      (
        await tx
          .select({ id: u.id })
          .from(u)
          .where(and(sql`${permission} = any(${u.staffPermissions})`, sql`${u.backOfficeActivatedAt} is not null`, isNull(u.erasedAt)))
          .orderBy(u.id)
      ).map((r) => r.id as UserId),
  };
}

const toCode = ({ revision, ...row }: typeof c.$inferSelect): DeviceLinkCode => DeviceLinkCode.restore(row as DeviceLinkCodeState, revision);

function linkCodes(tx: Db): DeviceLinkCodes {
  return {
    async save(code) {
      const row = { ...code.snapshot(), revision: code.storedRevision + 1 };
      await saved(
        "DeviceLinkCode",
        code,
        code.storedRevision === 0
          ? tx.insert(c).values(row).returning({ id: c.id })
          : tx.update(c).set(row).where(and(eq(c.id, code.id), eq(c.revision, code.storedRevision))).returning({ id: c.id }),
      );
    },
    async findByHash(hash) {
      const [row] = await tx.select().from(c).where(eq(c.codeHash, hash)).orderBy(sql`(${c.state} = 'issued') desc`, desc(c.issuedAt)).limit(1);
      return row ? toCode(row) : undefined;
    },
    openForChild: async (childId, brandId) =>
      (await tx.select().from(c).where(and(eq(c.childId, childId), eq(c.state, "issued"), brandId === undefined ? undefined : eq(c.brandId, brandId))).orderBy(c.id)).map(toCode),
    openIssuedBy: async (parentId, accountId) =>
      (await tx.select().from(c).where(and(eq(c.issuedBy, parentId), eq(c.accountId, accountId), eq(c.state, "issued"))).orderBy(c.id)).map(toCode),
    deleteExpiredBefore: async (time) => (await tx.delete(c).where(lt(c.expiresAt, time)).returning({ id: c.id })).length,
  };
}

const toDevice = ({ revision, ...row }: typeof d.$inferSelect): LinkedDevice => LinkedDevice.restore(row as LinkedDeviceState, revision);

function devices(tx: Db): LinkedDevices {
  const first = (rows: (typeof d.$inferSelect)[]) => (rows[0] ? toDevice(rows[0]) : undefined);
  return {
    find: async (id) => first(await tx.select().from(d).where(eq(d.id, id))),
    lock: async (id) => first(await tx.select().from(d).where(eq(d.id, id)).for("update")),
    async save(device) {
      const row = { ...device.snapshot(), revision: device.storedRevision + 1 };
      await saved(
        "LinkedDevice",
        device,
        device.storedRevision === 0
          ? tx.insert(d).values(row).returning({ id: d.id })
          : tx.update(d).set(row).where(and(eq(d.id, device.id), eq(d.revision, device.storedRevision))).returning({ id: d.id }),
      );
    },
    ofChild: async (childId, brandId) =>
      (await tx.select().from(d).where(and(eq(d.childId, childId), brandId === undefined ? undefined : eq(d.brandId, brandId))).orderBy(d.id)).map(toDevice),
    async delete(id, now) {
      await tx.insert(deletedLinks).values({ linkId: id, deletedAt: now }).onConflictDoNothing();
      await tx.delete(d).where(eq(d.id, id));
    },
  };
}

function challenges(tx: Db): SignInChallenges {
  return {
    add: async (x) => void (await tx.insert(ch).values(x)),
    async consume(hash, linkId, now) {
      // One statement, so of two uses at once only one can win.
      const rows = await tx
        .update(ch)
        .set({ usedAt: now })
        .where(and(eq(ch.hash, hash), eq(ch.linkId, linkId), isNull(ch.usedAt), sql`${ch.expiresAt} > ${now.toISOString()}::timestamptz`))
        .returning({ hash: ch.hash });
      return rows.length > 0;
    },
    deleteExpiredBefore: async (time) => (await tx.delete(ch).where(lt(ch.expiresAt, time)).returning({ h: ch.hash })).length,
  };
}

function emailDeliveries(tx: Db): EmailDeliveries {
  return {
    add: async (x) => void (await tx.insert(e).values(x).onConflictDoNothing()),
    async find(id) {
      const [row] = await tx.select().from(e).where(eq(e.id, id));
      return row ? ({ ...row, kind: row.kind as EmailKind, userId: row.userId as UserId } satisfies EmailDelivery) : undefined;
    },
    delete: async (id) => void (await tx.delete(e).where(eq(e.id, id))),
    deleteForUser: async (userId, kinds) => void (await tx.delete(e).where(and(eq(e.userId, userId), inArray(e.kind, [...kinds])))),
    deleteExpiredBefore: async (time) => (await tx.delete(e).where(lt(e.expiresAt, time)).returning({ id: e.id })).length,
  };
}

function erasureRuns(tx: Db): ErasureRuns {
  return {
    lock: async (id) => (await tx.select().from(r).where(eq(r.deletionId, id)).for("update"))[0],
    add: async (run) => void (await tx.insert(r).values(run).onConflictDoNothing()),
    update: async (run) => void (await tx.update(r).set(run).where(eq(r.deletionId, run.deletionId))),
  };
}
