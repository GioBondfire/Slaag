import type { AlertType, Channel, Lane } from "../../domain/contract/alert-types.js";
import type { Delivery, DeliveryState } from "../../domain/deliveries/delivery.js";
import type { OmissionReason } from "../../domain/deliveries/drop-reason.js";
import type { BlockedAddress, BlockReason } from "../../domain/email-addresses/blocked-address.js";
import type { FeedbackKind } from "../../domain/email-addresses/feedback-rule.js";
import type { Notice, NoticeState } from "../../domain/notices/notice.js";
import type { Mute } from "../../domain/preferences/notification-preferences.js";
import type { PushRegistration } from "../../domain/push/push-registration.js";

/** Lock order, always: account marker, then User (in ID order), then notice, then delivery. */
export interface Notices {
  /** Does nothing if its source key exists; says whether it was new. */
  add(notice: Notice): Promise<boolean>;
  find(id: string): Promise<Notice | undefined>;
  lock(id: string): Promise<Notice | undefined>;
  save(notice: Notice): Promise<void>;
  /** Waiting notices whose time has come, oldest first. */
  idsToPlan(now: Date, limit: number): Promise<string[]>;
  /** The deletion emails find each other through the address they share. */
  findByHeldDelivery(heldDeliveryId: string, alertType: AlertType): Promise<Notice | undefined>;
}

export interface Deliveries {
  /** Does nothing if the same address already has one for this notice; says whether it was new. */
  add(delivery: Delivery): Promise<boolean>;
  find(id: string): Promise<Delivery | undefined>;
  lock(id: string): Promise<Delivery | undefined>;
  save(delivery: Delivery): Promise<void>;
  ofNotice(noticeId: string): Promise<Delivery[]>;
  /** Locks due rows no other worker holds: by rank, then due time. */
  lockDue(lane: Lane, now: Date, limit: number): Promise<Delivery[]>;
  /** Locks rows whose worker let its lease run out. */
  lockEndedLeases(now: Date, limit: number): Promise<Delivery[]>;
  /** Locks unconfirmed rows whose wait for a report is over. */
  lockWaitedOut(now: Date, limit: number): Promise<Delivery[]>;
  /** Finished ones whose address Identity may still be holding. */
  withUnfinishedAddress(types: readonly AlertType[], limit: number): Promise<string[]>;
  /** When the longest-waiting due row of each lane was due. */
  oldestDue(now: Date): Promise<Partial<Record<Lane, Date>>>;
}

export interface PlanningOmission {
  noticeId: string;
  /** Null: there was nobody to tell. */
  userId: string | null;
  channel: Channel | null;
  reason: OmissionReason;
}

export interface DeletedAccounts {
  /** One of recording, planning and erasing at a time for this account and brand, until the transaction ends. */
  lock(accountId: string, brandId: string): Promise<void>;
  isDeleted(accountId: string, brandId: string): Promise<boolean>;
  mark(accountId: string, brandId: string, at: Date): Promise<void>;
}

/** Marks that a User's settings were removed, so a request already under way doesn't bring them back (N27). */
export interface Departures {
  /** One of removing and writing at a time for this User, until the transaction ends. */
  lock(userId: string): Promise<void>;
  /** Brand null: every brand. Each mark is new, also for the same User. */
  mark(userId: string, brandId: string | null, mark: string, at: Date): Promise<void>;
  /** The marks that count for this brand. */
  marksOf(userId: string, brandId: string): Promise<string[]>;
}

export interface Mutes {
  ofUsers(userIds: readonly string[], brandId: string): Promise<Mute[]>;
  add(mute: Mute): Promise<void>;
  remove(mute: Mute): Promise<void>;
  removeUser(userId: string, brandId?: string): Promise<void>;
}

export interface PushRegistrations {
  find(id: string): Promise<PushRegistration | undefined>;
  ofUsers(userIds: readonly string[], brandId: string): Promise<PushRegistration[]>;
  /**
   * Creates or refreshes this User's registration. The installation's other registrations in this brand
   * follow only if they hold this token or `previousToken`: knowing it proves it is the same phone (N33).
   */
  register(registration: PushRegistration, previousToken: string | null): Promise<void>;
  remove(installationId: string, userId: string, brandId: string): Promise<void>;
  removeById(id: string): Promise<void>;
  removeByDevice(linkedDeviceId: string): Promise<void>;
  /** Only while it is still the stored token: a late refusal never removes a renewed one. */
  removeByToken(token: string): Promise<void>;
  removeUser(userId: string, brandId?: string): Promise<void>;
}

export interface BlockedAddresses {
  find(addressHash: string): Promise<BlockedAddress | undefined>;
  /** Merges with what is there in one step: reports about one address may be applied at the same moment. */
  block(addressHash: string, reason: BlockReason, at: Date): Promise<void>;
  /** Says whether it was blocked. */
  remove(addressHash: string): Promise<boolean>;
}

export interface FeedbackEntry {
  reportId: string;
  deliveryId: string;
  attempt: number | null;
  kind: FeedbackKind;
  reason: string | null;
  occurredAt: Date;
  addressHash: string | null;
}

export interface FeedbackInbox {
  /** Does nothing for a report that is already there. */
  add(entry: FeedbackEntry): Promise<void>;
  /** Locks unprocessed entries, oldest first. */
  lockUnprocessed(limit: number): Promise<FeedbackEntry[]>;
  markProcessed(reportId: string, at: Date): Promise<void>;
  /** A stored acceptance of this delivery, processed or not (N22). */
  acceptanceOf(deliveryId: string): Promise<{ at: Date; attempt: number | null } | null>;
}

export interface StaffAction {
  id: string;
  action: "sendAgain" | "unblockAddress";
  deliveryId: string | null;
  userId: string | null;
  staffUserId: string;
  reason: string;
  outcome: string;
  at: Date;
}

export interface HistoryEntry {
  notice: NoticeState;
  deliveries: DeliveryState[];
  omissions: PlanningOmission[];
  staffActions: StaffAction[];
}

/** Where a page ended: newest first, then by ID. */
export interface PageCursor {
  createdAt: Date;
  id: string;
}

export interface Cutoffs {
  records: Date;
  billingRecords: Date;
  staffActions: Date;
  feedbackReports: Date;
  deletedAccountMarkers: Date;
  unusedRegistrations: Date;
  blockedAddresses: Date;
  departures: Date;
}
export type PurgeCounts = Record<"notices" | "staffActions" | "feedbackReports" | "deletedAccountMarkers" | "registrations" | "blockedAddresses" | "departures", number>;

export interface NotificationsRepositories {
  notices: Notices;
  deliveries: Deliveries;
  omissions: { add(omission: PlanningOmission): Promise<void> };
  deletedAccounts: DeletedAccounts;
  departures: Departures;
  mutes: Mutes;
  registrations: PushRegistrations;
  blockedAddresses: BlockedAddresses;
  feedback: FeedbackInbox;
  staffActions: { add(action: StaffAction): Promise<void> };
  /** Notices and everything that hangs on them. */
  erase: {
    account(accountId: string, brandId: string): Promise<void>;
    user(userId: string): Promise<void>;
  };
  records: {
    /** One account's notices, newest first, before the given one. */
    history(accountId: string, page: { before: PageCursor | null; limit: number }): Promise<HistoryEntry[]>;
    /** Notices of these types where something didn't arrive as it should; the query decides which count. */
    withProblems(types: readonly AlertType[], page: { before: PageCursor | null; limit: number }): Promise<HistoryEntry[]>;
    purge(cutoffs: Cutoffs, billingTypes: readonly AlertType[]): Promise<PurgeCounts>;
  };
}
