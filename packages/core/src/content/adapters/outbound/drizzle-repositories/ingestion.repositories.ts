import { contentSchema as c } from "@slaag/db";
import { asc, inArray } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { AiTaskRepository, FactCandidateRepository, Repository, StandardNodeCandidateRepository, StandardNodeRepository } from "../../../application/ports/repositories.js";
import { AiRoutingTable, type AiRoutingTableState, type AiTaskKind } from "../../../domain/ai-work/ai-routing-table.js";
import { AiTask, type AiTaskState } from "../../../domain/ai-work/ai-task.js";
import { FactCandidate, type FactCandidateState } from "../../../domain/ingestion/fact-candidate.js";
import { Standard, type StandardState } from "../../../domain/standards/standard.js";
import { StandardNode, type StandardNodeState } from "../../../domain/standards/standard-node.js";
import { StandardNodeCandidate, type StandardNodeCandidateState } from "../../../domain/standards/standard-node-candidate.js";
import { NotFound } from "../../../../shared/kernel/errors.js";
import { actorRefOf, actorText, compact, eq, rootRepository, saveRoot } from "./support.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";

type Row = Record<string, unknown>;

/** Revives ISO date strings (from JSONB) under the given keys, recursively. */
/** AI task statuses that still need work: submit, collect or record. */
const OUTSTANDING = ["queued", "submitted", "done", "failed"];

export function reviveDates<T>(v: T, keys: readonly string[] = ["at"]): T {
  if (Array.isArray(v)) return v.map((x) => reviveDates(x, keys)) as T;
  if (v && typeof v === "object" && !(v instanceof Date)) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, keys.includes(k) && typeof x === "string" ? new Date(x) : reviveDates(x, keys)])) as T;
  }
  return v;
}


export function standardRepository(db: Db): Repository<Standard> {
  return rootRepository<StandardState, Standard>({
    db,
    name: "Standard",
    table: c.standards,
    whereId: (id) => eq(c.standards.id, id),
    idOf: (r) => r.id as string,
    toRow: (s) => ({ ...s }),
    fromRow: ({ revision: _r, ...r }) => r as unknown as StandardState,
    restore: Standard.restore,
  });
}

export function standardNodeRepository(db: Db): StandardNodeRepository {
  const base = rootRepository<StandardNodeState, StandardNode>({
    db,
    name: "StandardNode",
    table: c.standardNodes,
    whereId: (id) => eq(c.standardNodes.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ texts: _t, metadata, ...s }) => ({ ...s, teachingTimeHours: metadata.teachingTimeHours ?? null, assessmentWeighting: metadata.assessmentWeighting ?? null }),
    fromRow: (r, ch) => ({
      id: r.id as string,
      standardId: r.standardId as string,
      level: r.level as number,
      parentId: (r.parentId as string) ?? null,
      order: r.order as number,
      metadata: compact({ teachingTimeHours: r.teachingTimeHours as number | undefined, assessmentWeighting: r.assessmentWeighting as number | undefined }),
      texts: Object.fromEntries((ch.texts as Row[]).map((t) => [t.language, { title: t.title, description: t.description, contentItems: t.contentItems }])) as StandardNodeState["texts"],
    }),
    restore: StandardNode.restore,
    children: [
      {
        name: "texts",
        table: c.standardNodeTexts,
        whereParent: (id) => eq(c.standardNodeTexts.nodeId, id),
        toRows: (s) => Object.entries(s.texts).map(([language, t]) => ({ nodeId: s.id, language, ...t })),
      },
    ],
  });
  return { ...base, listByStandard: (id) => base.findWhere(eq(c.standardNodes.standardId, id)) };
}

export function standardNodeCandidateRepository(db: Db): StandardNodeCandidateRepository {
  const base = rootRepository<StandardNodeCandidateState, StandardNodeCandidate>({
    db,
    name: "StandardNodeCandidate",
    table: c.standardNodeCandidates,
    whereId: (id) => eq(c.standardNodeCandidates.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ text, ...s }) => ({ ...s, ...text }),
    fromRow: (r) => {
      const { title, description, contentItems, revision: _r, ...rest } = r;
      return { ...(rest as unknown as StandardNodeCandidateState), text: { title: title as string, description: description as string, contentItems: contentItems as string[] } };
    },
    restore: StandardNodeCandidate.restore,
  });
  return { ...base, listBySourceDocument: (id) => base.findWhere(eq(c.standardNodeCandidates.sourceDocumentId, id)) };
}

/** Fact candidates: core as columns, anchor/links/proposal/resolution/history as JSONB (an AI record). */
export function factCandidateRepository(db: Db): FactCandidateRepository {
  const base = rootRepository<FactCandidateState, FactCandidate>({
    db,
    name: "FactCandidate",
    table: c.factCandidates,
    whereId: (id) => eq(c.factCandidates.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ core, ...s }) => ({ ...s, ...core }),
    fromRow: (r) => {
      const { canonicalStatement, paraphrases, factType, keyTerms, revision: _r, resolution, history, ...rest } = r;
      return {
        ...(rest as unknown as FactCandidateState),
        core: { canonicalStatement, paraphrases, factType, keyTerms } as FactCandidateState["core"],
        resolution: reviveDates(resolution as FactCandidateState["resolution"]),
        history: reviveDates(history as FactCandidateState["history"]),
      };
    },
    restore: FactCandidate.restore,
  });
  return { ...base, listByPageVersion: (id) => base.findWhere(eq(c.factCandidates.pageVersionId, id)) };
}

export function aiTaskRepository(db: Db): AiTaskRepository {
  const t = c.aiTasks;
  const base = rootRepository<AiTaskState, AiTask>({
    db,
    name: "AiTask",
    table: t,
    whereId: (id) => eq(t.id, id),
    idOf: (r) => r.id as string,
    toRow: ({ route, ...s }) => ({ ...s, provider: route?.provider ?? null, model: route?.model ?? null, promptVersion: route?.promptVersion ?? null }),
    fromRow: (r) => {
      const { provider, model, promptVersion, revision: _r, ...rest } = r;
      return { ...(rest as unknown as AiTaskState), route: provider ? { provider: provider as string, model: model as string, promptVersion: promptVersion as string } : null };
    },
    restore: AiTask.restore,
  });
  const byStatus = async (statuses: string[], limit: number) => {
    const rows = await db.select({ id: t.id }).from(t).where(inArray(t.status, statuses)).orderBy(asc(t.submittedAt)).limit(limit);
    return inSequence(rows, (r) => base.load(r.id));
  };
  return {
    ...base,
    listUnrecorded: (limit) => byStatus(["done", "failed"], limit),
    listQueued: (limit) => byStatus(["queued"], limit),
    hasOutstanding: async () => (await db.select({ id: t.id }).from(t).where(inArray(t.status, OUTSTANDING)).limit(1)).length > 0,
  };
}

/**
 * The routing table is one aggregate (id "default") stored as a revision row plus one row per
 * (task kind, role) in ai_routes.
 */
export function aiRoutingTableRepository(db: Db): Repository<AiRoutingTable> {
  const find = async (id: string) => {
    const [root] = await db.select().from(c.aiRoutingTables).where(eq(c.aiRoutingTables.id, id));
    if (!root) return undefined;
    const rows = await db.select().from(c.aiRoutes);
    const s: AiRoutingTableState = { id, routes: {}, shadows: {} };
    for (const r of rows) {
      const entry = { route: { provider: r.provider, model: r.model, promptVersion: r.promptVersion }, setBy: actorRefOf(r.setBy), setAt: r.setAt };
      if (r.role === "shadow") s.shadows[r.taskKind as AiTaskKind] = { ...entry, sampleRate: r.sampleRate ?? 0 };
      else s.routes[r.taskKind as AiTaskKind] = entry;
    }
    return AiRoutingTable.restore(s, root.revision);
  };
  return {
    find,
    async load(id) {
      const a = await find(id);
      if (!a) throw new NotFound("AiRoutingTable", id);
      return a;
    },
    async save(table) {
      const s = table.snapshot();
      const next = await saveRoot(db, c.aiRoutingTables, eq(c.aiRoutingTables.id, table.id), { id: table.id }, table, "AiRoutingTable");
      await db.delete(c.aiRoutes);
      const rows = [
        ...Object.entries(s.routes).map(([kind, e]) => ({ taskKind: kind, role: "champion", ...e.route, sampleRate: null, setBy: actorText(e.setBy), setAt: e.setAt })),
        ...Object.entries(s.shadows).map(([kind, e]) => ({ taskKind: kind, role: "shadow", ...e.route, sampleRate: e.sampleRate, setBy: actorText(e.setBy), setAt: e.setAt })),
      ];
      if (rows.length > 0) await db.insert(c.aiRoutes).values(rows);
      table.markSaved(next);
    },
  };
}

