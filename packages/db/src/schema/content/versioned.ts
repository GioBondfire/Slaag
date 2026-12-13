import { index, integer, primaryKey, text } from "drizzle-orm/pg-core";
import { actor, content, ts } from "./common.js";

/**
 * Shared by every versioned item kind (fact_core, anchor, link_set, question, exhibit_alternative):
 * holds currently in place, and the transition log (CONTENT-CONTEXT.md: "transition_log").
 */
export const itemHolds = content.table("item_holds", {
  itemKind: text("item_kind").notNull(),
  itemId: text("item_id").notNull(),
  reason: text("reason").notNull(),
  placedAt: ts("placed_at").notNull(),
  placedBy: actor("placed_by").notNull(),
  cause: text("cause"),
}, (t) => [primaryKey({ columns: [t.itemKind, t.itemId, t.reason] })]);

export const transitionLog = content.table("transition_log", {
  itemKind: text("item_kind").notNull(),
  itemId: text("item_id").notNull(),
  seq: integer("seq").notNull(),
  at: ts("at").notNull(),
  by: actor("by").notNull(),
  version: integer("version"),
  from: text("from").notNull(),
  to: text("to").notNull(),
  reason: text("reason"),
}, (t) => [primaryKey({ columns: [t.itemKind, t.itemId, t.seq] }), index("transition_log_at_idx").on(t.at)]);
