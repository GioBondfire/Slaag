import { InMemoryAggregateTable, type InMemoryTables } from "../../../../shared/adapters/fakes/in-memory-tables.js";
import { ConcurrencyConflict } from "../../../../shared/kernel/errors.js";
import type { UsageRefunds } from "../../../../usage-limits/usage-limits.js";
import type { EmailDelivery, ErasureRun, IdentityRepositories, StaffPermissionChange } from "../../../application/ports/repositories.js";
import { DeviceLinkCode, type DeviceLinkCodeState } from "../../../domain/devices/device-link-code.js";
import { LinkedDevice, type LinkedDeviceState } from "../../../domain/devices/linked-device.js";
import type { SignInChallenge } from "../../../domain/devices/sign-in-challenge.js";
import { User, type UserState } from "../../../domain/users/user.js";

type StoredChallenge = SignInChallenge & { usedAt: Date | null };

/** Identity's repositories in memory. Locks need nothing: the fake unit of work runs one at a time. */
export function inMemoryIdentityRepositories(tables: InMemoryTables, usage: UsageRefunds): IdentityRepositories {
  const users = new InMemoryAggregateTable<UserState, User>(tables, "User", User.restore);
  const codes = new InMemoryAggregateTable<DeviceLinkCodeState, DeviceLinkCode>(tables, "DeviceLinkCode", DeviceLinkCode.restore);
  const devices = new InMemoryAggregateTable<LinkedDeviceState, LinkedDevice>(tables, "LinkedDevice", LinkedDevice.restore);
  const plain = <T>(name: string) => {
    const rows = tables.table<T>(name);
    return {
      get: (id: string) => structuredClone(rows.get(id)?.state),
      set: (id: string, state: T) => void rows.set(id, { revision: 1, state: structuredClone(state) }),
      deleteWhere(test: (state: T) => boolean): number {
        const gone = [...rows].filter(([, r]) => test(r.state)).map(([id]) => id);
        for (const id of gone) rows.delete(id);
        return gone.length;
      },
    };
  };
  const challenges = plain<StoredChallenge>("SignInChallenge");
  const deliveries = plain<EmailDelivery>("EmailDelivery");
  const runs = plain<ErasureRun>("ErasureRun");
  const changes = plain<StaffPermissionChange>("StaffPermissionChange");
  const deleted = plain<{ deletedAt: Date }>("DeletedLink");
  const byProfile = async (ref: string) => (await users.filter((u) => u.signInProfileRef === ref))[0];

  return {
    users: {
      find: (id) => users.find(id),
      findByProfile: byProfile,
      lock: (id) => users.find(id),
      save: (u) => users.save(u),
      async addIfNew(user) {
        if (user.signInProfileRef && (await byProfile(user.signInProfileRef))) return false;
        await users.save(user);
        return true;
      },
      lockStaffPermissions: async () => {},
      countActiveAdministrators: async (except) => (await users.filter((u) => u.id !== except)).filter((u) => u.isActiveAdministrator).length,
      activeStaffWith: async (permission) => (await users.filter((u) => u.staffPermissions.includes(permission) && u.backOfficeActivatedAt !== null && u.erasedAt === null)).map((u) => u.id),
    },
    linkCodes: {
      async save(code) {
        const { id, childId, brandId, state } = code.snapshot();
        // The database's partial unique index: one live code per child and brand.
        if (state === "issued" && codes.states().some((c) => c.id !== id && c.state === "issued" && c.childId === childId && c.brandId === brandId)) {
          throw new ConcurrencyConflict("DeviceLinkCode", id, 0, 1);
        }
        await codes.save(code);
      },
      async findByHash(hash) {
        const found = (await codes.filter((c) => c.codeHash === hash)).map((c) => ({ c, s: c.snapshot() }));
        found.sort((a, b) => Number(b.s.state === "issued") - Number(a.s.state === "issued") || b.s.issuedAt.getTime() - a.s.issuedAt.getTime());
        return found[0]?.c;
      },
      openForChild: (childId, brandId) => codes.filter((c) => c.state === "issued" && c.childId === childId && (brandId === undefined || c.brandId === brandId)),
      openIssuedBy: (parentId, accountId) => codes.filter((c) => c.state === "issued" && c.issuedBy === parentId && c.accountId === accountId),
      deleteExpiredBefore: async (time) => plain<DeviceLinkCodeState>("DeviceLinkCode").deleteWhere((c) => c.expiresAt < time),
    },
    devices: {
      find: (id) => devices.find(id),
      lock: (id) => devices.find(id),
      save: (d) => devices.save(d),
      ofChild: (childId, brandId) => devices.filter((d) => d.childId === childId && (brandId === undefined || d.brandId === brandId)),
      async delete(id, now) {
        deleted.set(id, { deletedAt: now });
        plain<LinkedDeviceState>("LinkedDevice").deleteWhere((d) => d.id === id);
      },
    },
    challenges: {
      add: async (c) => challenges.set(c.hash, { ...c, usedAt: null }),
      async consume(hash, linkId, now) {
        const c = challenges.get(hash);
        if (!c || c.linkId !== linkId || c.usedAt || c.expiresAt <= now) return false;
        challenges.set(hash, { ...c, usedAt: now });
        return true;
      },
      deleteExpiredBefore: async (time) => challenges.deleteWhere((c) => c.expiresAt < time),
    },
    emailDeliveries: {
      add: async (d) => void (deliveries.get(d.id) ?? deliveries.set(d.id, d)),
      find: async (id) => deliveries.get(id),
      delete: async (id) => void deliveries.deleteWhere((d) => d.id === id),
      deleteForUser: async (userId, kinds) => void deliveries.deleteWhere((d) => d.userId === userId && kinds.includes(d.kind)),
      deleteExpiredBefore: async (time) => deliveries.deleteWhere((d) => d.expiresAt < time),
    },
    erasureRuns: {
      lock: async (id) => runs.get(id),
      add: async (run) => void (runs.get(run.deletionId) ?? runs.set(run.deletionId, run)),
      update: async (run) => runs.set(run.deletionId, run),
    },
    permissionChanges: { add: async (c) => changes.set(c.id, c) },
    usage,
  };
}
