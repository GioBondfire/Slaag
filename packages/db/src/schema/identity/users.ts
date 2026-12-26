import { sql } from "drizzle-orm";
import { boolean, index, integer, text, uniqueIndex } from "drizzle-orm/pg-core";
import { identity, ts } from "./common.js";
import { signInProfile } from "./sign-in-provider.js";

/** Every person: parents, children and staff, with Slaag's own UserId (I62). */
export const users = identity.table(
  "users",
  {
    id: text("id").primaryKey(),
    /** Set only by CreateChildUser; being a parent is Account's role, never stored here (I31). */
    isChild: boolean("is_child").notNull(),
    /** The provider's record; null for children and erased Users. */
    signInProfileRef: text("sign_in_profile_ref").references(() => signInProfile.id, { onDelete: "set null" }),
    staffPermissions: text("staff_permissions").array().notNull(),
    /** First verified back-office sign-in; kept after that sign-in expires. */
    backOfficeActivatedAt: ts("back_office_activated_at"),
    /** Hand-overs issued before this are refused; only ever moves forward. */
    signInsEndedAt: ts("sign_ins_ended_at"),
    /** Children: removed from the account (I58). */
    removedAt: ts("removed_at"),
    erasedAt: ts("erased_at"),
    createdAt: ts("created_at").notNull(),
    revision: integer("revision").notNull(),
  },
  (t) => [uniqueIndex("users_sign_in_profile_uq").on(t.signInProfileRef), index("users_staff_idx").on(t.id).where(sql`cardinality(${t.staffPermissions}) > 0`)],
);
