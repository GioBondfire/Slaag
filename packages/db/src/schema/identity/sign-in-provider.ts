import { bigint, boolean, index, integer, text, uniqueIndex } from "drizzle-orm/pg-core";
import { identity, ts } from "./common.js";

/**
 * Better Auth's tables under Slaag's names (IDENTITY-CONTEXT.md §9), defined here and never generated
 * by Better Auth's own tool. Property names are Better Auth's field names (its Drizzle adapter looks
 * columns up by them); column names are ours. Only the sign-in-provider adapter touches these tables.
 */

/** Its `user`: parents and staff only, with its own ID (I34, I62). */
export const signInProfile = identity.table("sign_in_profile", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  name: text("name").notNull(),
  image: text("image"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Its `account`: one row per method (`credential` = password, `google`). Google's tokens are never kept. */
export const signInMethod = identity.table(
  "sign_in_method",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("sign_in_profile_id")
      .notNull()
      .references(() => signInProfile.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("oauth_scope"),
    password: text("password_hash"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("sign_in_method_profile_idx").on(t.userId), uniqueIndex("sign_in_method_provider_account_uq").on(t.providerId, t.accountId)],
);

/** Its `session`: one signed-in browser or app, stamped at creation with its scope and method (I48). */
export const signIn = identity.table(
  "sign_in",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    userId: text("sign_in_profile_id")
      .notNull()
      .references(() => signInProfile.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    /** `web`, `android` or `backOffice`; `scopeBrand` is null only for the back office. */
    scopeApp: text("scope_app").notNull(),
    scopeBrand: text("scope_brand"),
    /** `password` or `google`: how this very sign-in was made (I42). */
    method: text("method").notNull(),
    /** Never moved by sliding expiry; from Google's auth_time for Google (I49, I50). */
    authenticatedAt: ts("authenticated_at").notNull(),
    /** Web child mode: the browser was handed over; the row only lets a sign-out reach the hand-over. */
    handedOverAt: ts("handed_over_at"),
  },
  (t) => [index("sign_in_profile_idx").on(t.userId), index("sign_in_expires_idx").on(t.expiresAt)],
);

/** Its `verification`: OAuth state and reset or set-password links; identifiers stored hashed. */
export const verification = identity.table(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier), index("verification_value_idx").on(t.value)],
);

/** Its rate-limit counters, shared by every instance (I66). */
export const rateLimit = identity.table("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});
