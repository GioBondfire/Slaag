import { contentSchema as c } from "@slaag/db";
import { asc } from "@slaag/db/orm";
import type { ItemKind, VersionedItemState } from "../../../domain/review/versioned-item.js";
import type { Version } from "../../../domain/review/version.js";
import { actorRefOf, actorText, and, compact, eq } from "./support.js";

type Row = Record<string, unknown>;

/** Version<T> metadata → version-table columns. */
export function versionMetaRow<T>(v: Version<T>): Row {
  return {
    number: v.number,
    state: v.state,
    basedOn: v.basedOn,
    createdBy: actorText(v.createdBy),
    createdAt: v.createdAt,
    feedback: v.feedback ?? null,
    reviewedBy: v.reviewedBy ? actorText(v.reviewedBy) : null,
    reviewedAt: v.reviewedAt ?? null,
    approval: v.approval ?? null,
    editImpact: v.editImpact ?? null,
    rejectionReason: v.rejectionReason ?? null,
    doubts: v.doubts ?? null,
    queue: v.queue ?? null,
  };
}

export function versionFromRow<T>(r: Row, content: T): Version<T> {
  return {
    number: r.number as number,
    state: r.state as Version<T>["state"],
    content,
    basedOn: (r.basedOn as number | null) ?? null,
    createdBy: actorRefOf(r.createdBy as string),
    createdAt: r.createdAt as Date,
    ...compact({
    feedback: r.feedback as string | undefined,
    reviewedBy: r.reviewedBy ? actorRefOf(r.reviewedBy as string) : undefined,
    reviewedAt: r.reviewedAt as Date | undefined,
    approval: r.approval as Version<T>["approval"],
    editImpact: r.editImpact as Version<T>["editImpact"],
    rejectionReason: r.rejectionReason as string | undefined,
    doubts: r.doubts as string[] | undefined,
    queue: r.queue as Version<T>["queue"],
    }),
  } as Version<T>;
}

export const retirementRow = (item: VersionedItemState<unknown>): Row => ({
  retiredAt: item.retired?.retiredAt ?? null,
  retiredBy: item.retired ? actorText(item.retired.retiredBy) : null,
  retiredReason: item.retired?.reason ?? null,
});

/** Child-table specs for holds and the transition log of one item kind. */
export function itemChildren(kind: ItemKind) {
  return [
    {
      name: "holds",
      table: c.itemHolds,
      whereParent: (id: string) => and(eq(c.itemHolds.itemKind, kind), eq(c.itemHolds.itemId, id)),
      toRows: (s: { id: string; item: VersionedItemState<unknown> }) =>
        s.item.holds.map((h) => ({ itemKind: kind, itemId: s.id, reason: h.reason, placedAt: h.placedAt, placedBy: actorText(h.placedBy), cause: h.cause ?? null })),
    },
    {
      name: "transitions",
      table: c.transitionLog,
      whereParent: (id: string) => and(eq(c.transitionLog.itemKind, kind), eq(c.transitionLog.itemId, id)),
      orderBy: asc(c.transitionLog.seq),
      toRows: (s: { id: string; item: VersionedItemState<unknown> }) =>
        s.item.transitions.map((t, seq) => ({ itemKind: kind, itemId: s.id, seq, at: t.at, by: actorText(t.by), version: t.version, from: t.from, to: t.to, reason: t.reason ?? null })),
    },
  ];
}

/** Rebuilds VersionedItemState from the root row, version rows (already mapped) and child rows. */
export function itemFromRows<T>(root: Row, versions: Version<T>[], children: Record<string, unknown[]>): VersionedItemState<T> {
  return {
    versions: versions.sort((a, b) => a.number - b.number),
    holds: (children.holds as Row[]).map((h) =>
      compact({ reason: h.reason as never, placedAt: h.placedAt as Date, placedBy: actorRefOf(h.placedBy as string), cause: h.cause as string | undefined }),
    ),
    retired: root.retiredAt ? { retiredAt: root.retiredAt as Date, retiredBy: actorRefOf(root.retiredBy as string), reason: root.retiredReason as string } : null,
    transitions: (children.transitions as Row[]).map((t) =>
      ({ at: t.at as Date, by: actorRefOf(t.by as string), version: (t.version as number | null) ?? null, from: t.from as string, to: t.to as string, ...compact({ reason: t.reason as string | undefined }) }),
    ),
  };
}
