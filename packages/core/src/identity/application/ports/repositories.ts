import type { StaffPermission, UserId } from "../../../shared/kernel/actor.js";
import type { UsageRefunds } from "../../../usage-limits/usage-limits.js";
import type { EmailKind } from "../../domain/contract/taken-delivery.js";
import type { DeviceLinkCode } from "../../domain/devices/device-link-code.js";
import type { LinkedDevice } from "../../domain/devices/linked-device.js";
import type { SignInChallenge } from "../../domain/devices/sign-in-challenge.js";
import type { User } from "../../domain/users/user.js";

/** Lock order, always: child User, then link code, then linked device. */
export interface Users {
  find(id: UserId): Promise<User | undefined>;
  findByProfile(signInProfileRef: string): Promise<User | undefined>;
  /** Loads the User and holds a row lock until the transaction ends. */
  lock(id: UserId): Promise<User | undefined>;
  save(user: User): Promise<void>;
  /** Inserts a parent or staff User unless its profile already has one; says whether it did. */
  addIfNew(user: User): Promise<boolean>;
  /** One writer of staff permissions at a time, until the transaction ends (I61). */
  lockStaffPermissions(): Promise<void>;
  countActiveAdministrators(except?: UserId): Promise<number>;
  /** Staff who hold exactly this permission, have signed in to the back office and aren't erased. */
  activeStaffWith(permission: StaffPermission): Promise<UserId[]>;
}

export interface DeviceLinkCodes {
  save(code: DeviceLinkCode): Promise<void>;
  /** The live code with this hash, else the newest ended one. */
  findByHash(codeHash: string): Promise<DeviceLinkCode | undefined>;
  /** Codes not ended yet (they may have run out of time), in every brand or one. */
  openForChild(childId: UserId, brandId?: string): Promise<DeviceLinkCode[]>;
  openIssuedBy(parentId: UserId, accountId: string): Promise<DeviceLinkCode[]>;
  deleteExpiredBefore(time: Date): Promise<number>;
}

export interface LinkedDevices {
  find(id: string): Promise<LinkedDevice | undefined>;
  lock(id: string): Promise<LinkedDevice | undefined>;
  save(device: LinkedDevice): Promise<void>;
  ofChild(childId: UserId, brandId?: string): Promise<LinkedDevice[]>;
  /** Removes the record and leaves the bare marker (I59). */
  delete(id: string, now: Date): Promise<void>;
}

export interface SignInChallenges {
  add(challenge: SignInChallenge): Promise<void>;
  /** Marks it used if it is this link's, unused and unexpired; says whether it did. */
  consume(hash: string, linkId: string, now: Date): Promise<boolean>;
  deleteExpiredBefore(time: Date): Promise<number>;
}

export type { EmailKind };

export interface EmailDelivery {
  id: string;
  kind: EmailKind;
  userId: UserId;
  recipientSealed: string;
  linkSealed: string | null;
  brandId: string | null;
  language: string;
  createdAt: Date;
  expiresAt: Date;
}

export interface EmailDeliveries {
  /** Does nothing if that ID already exists. */
  add(delivery: EmailDelivery): Promise<void>;
  find(id: string): Promise<EmailDelivery | undefined>;
  delete(id: string): Promise<void>;
  deleteForUser(userId: UserId, kinds: readonly EmailKind[]): Promise<void>;
  deleteExpiredBefore(time: Date): Promise<number>;
}

export interface ErasureRun {
  deletionId: string;
  brandId: string;
  stepsDone: string[];
  startedAt: Date;
  finishedAt: Date | null;
}

export interface ErasureRuns {
  /** Locks the run until the transaction ends. */
  lock(deletionId: string): Promise<ErasureRun | undefined>;
  add(run: ErasureRun): Promise<void>;
  update(run: ErasureRun): Promise<void>;
}

export interface StaffPermissionChange {
  id: string;
  userId: UserId;
  changedBy: string;
  before: readonly StaffPermission[];
  after: readonly StaffPermission[];
  reason: "invited" | "changed" | "bootstrap";
  changedAt: Date;
}

export interface IdentityRepositories {
  users: Users;
  linkCodes: DeviceLinkCodes;
  devices: LinkedDevices;
  challenges: SignInChallenges;
  emailDeliveries: EmailDeliveries;
  erasureRuns: ErasureRuns;
  permissionChanges: { add(change: StaffPermissionChange): Promise<void> };
  /** Refunds in the same transaction as the success they belong to. */
  usage: UsageRefunds;
}
