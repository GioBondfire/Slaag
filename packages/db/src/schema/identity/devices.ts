import { sql } from "drizzle-orm";
import { index, integer, text, uniqueIndex } from "drizzle-orm/pg-core";
import { identity, ts } from "./common.js";
import { users } from "./users.js";

/** One-time codes a parent issues for one child. Only the keyed hash is stored. */
export const deviceLinkCodes = identity.table(
  "device_link_codes",
  {
    id: text("id").primaryKey(),
    codeHash: text("code_hash").notNull(),
    childId: text("child_id")
      .notNull()
      .references(() => users.id),
    brandId: text("brand_id").notNull(),
    accountId: text("account_id").notNull(),
    issuedBy: text("issued_by")
      .notNull()
      .references(() => users.id),
    issuedAt: ts("issued_at").notNull(),
    expiresAt: ts("expires_at").notNull(),
    /** issued | redeemed | expired | superseded | cancelled */
    state: text("state").notNull(),
    endedAt: ts("ended_at"),
    /** The link this code created, for recognising a retried redemption. No FK: the link may be deleted. */
    redeemedLinkId: text("redeemed_link_id"),
    revision: integer("revision").notNull(),
  },
  (t) => [
    uniqueIndex("device_link_codes_one_live_uq").on(t.childId, t.brandId).where(sql`state = 'issued'`),
    uniqueIndex("device_link_codes_live_hash_uq").on(t.codeHash).where(sql`state = 'issued'`),
    index("device_link_codes_hash_idx").on(t.codeHash),
    index("device_link_codes_issuer_idx").on(t.issuedBy).where(sql`state = 'issued'`),
  ],
);

/** A child's device-bound sign-in method: one per child, installation and brand (I18). */
export const linkedDevices = identity.table(
  "linked_devices",
  {
    id: text("id").primaryKey(),
    childId: text("child_id")
      .notNull()
      .references(() => users.id),
    brandId: text("brand_id").notNull(),
    installationId: text("installation_id").notNull(),
    publicKey: text("public_key").notNull(),
    label: text("label").notNull(),
    platform: text("platform").notNull(),
    linkedAt: ts("linked_at").notNull(),
    linkedBy: text("linked_by").notNull(),
    lastSeenAt: ts("last_seen_at"),
    revokedAt: ts("revoked_at"),
    revokedBy: text("revoked_by"),
    revocationReason: text("revocation_reason"),
    revision: integer("revision").notNull(),
  },
  (t) => [index("linked_devices_child_idx").on(t.childId, t.brandId)],
);

/** Links deleted with an account: the bare ID, so late events cannot bring one back (I59). */
export const deletedLinks = identity.table("deleted_links", { linkId: text("link_id").primaryKey(), deletedAt: ts("deleted_at").notNull() });

/** Single-use challenges for background sign-in, one link each (I65). Only the hash is stored. */
export const signInChallenges = identity.table(
  "sign_in_challenges",
  {
    hash: text("hash").primaryKey(),
    linkId: text("link_id").notNull(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
  },
  (t) => [index("sign_in_challenges_expires_idx").on(t.expiresAt)],
);
