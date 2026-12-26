import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, doublePrecision, integer, pgSchema, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/** Content's PostgreSQL schema: every Content table is `content.<name>`. */
export const content = pgSchema("content");

export const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** Actor references are stored as "staff:<userId>", "parent:<userId>", "child:<userId>" or "system:<process>". */
export const actor = (name: string) => text(name);

/** Optimistic concurrency: the aggregate root's stored revision. */
export const revision = () => integer("revision").notNull();

/** Retirement of a versioned item (one per item, on its root row). */
export const retirement = () => ({
  retiredAt: ts("retired_at"),
  retiredBy: actor("retired_by"),
  retiredReason: text("retired_reason"),
});

/** Columns every version row has, whatever the item kind (Version<T> minus content). */
export const versionMeta = () => ({
  number: integer("number").notNull(),
  state: text("state").notNull(),
  basedOn: integer("based_on"),
  createdBy: actor("created_by").notNull(),
  createdAt: ts("created_at").notNull(),
  feedback: text("feedback"),
  reviewedBy: actor("reviewed_by"),
  reviewedAt: ts("reviewed_at"),
  approval: text("approval"),
  editImpact: text("edit_impact"),
  rejectionReason: text("rejection_reason"),
  doubts: text("doubts").array(),
  queue: text("queue"),
});

/** A relative page region (0–1). */
export const region = (prefix = "region") => ({
  x: doublePrecision(`${prefix}_x`).notNull(),
  y: doublePrecision(`${prefix}_y`).notNull(),
  width: doublePrecision(`${prefix}_width`).notNull(),
  height: doublePrecision(`${prefix}_height`).notNull(),
});

export { boolean };

/**
 * At most one open draft (draft or in review) per versioned item: no-race row 19 (R17). The version
 * tables are rewritten in the item's transaction, so this is a backstop to the optimistic revision.
 */
export const oneOpenDraft = (name: string, itemColumn: AnyPgColumn, stateColumn: AnyPgColumn) =>
  uniqueIndex(name).on(itemColumn).where(sql`${stateColumn} in ('draft', 'in_review')`);
