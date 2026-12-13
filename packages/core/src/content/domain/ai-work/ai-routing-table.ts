import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import type { AiRoute } from "./provenance.js";

export const AI_TASK_KINDS = [
  "index_proposal",
  "page_reading",
  "candidate_extraction",
  "match_judgement",
  "question_generation",
  "model_answer_check",
  "duplicate_question_check",
  "standard_extraction",
  "standard_node_match",
  "ai_review",
  "regeneration",
] as const;
export type AiTaskKind = (typeof AI_TASK_KINDS)[number];

export interface RouteEntry {
  route: AiRoute;
  setBy: ActorRef;
  setAt: Date;
}

export interface AiRoutingTableState {
  /** One per environment. */
  id: string;
  routes: Partial<Record<AiTaskKind, RouteEntry>>;
  shadows: Partial<Record<AiTaskKind, RouteEntry & { sampleRate: number }>>;
}

/**
 * For each AI task kind: the route (provider, model, prompt version) and an optional shadow route
 * with a sample rate (default 0%). Set freely by a system administrator: there is no evaluation gate
 * (R14); suitability is judged by people from production signals (RoutePerformance). Changes apply
 * to new submissions only.
 */
export class AiRoutingTable extends AggregateRoot<AiRoutingTableState> {
  static readonly ID = "default";

  static restore(s: AiRoutingTableState, r: number): AiRoutingTable {
    return new AiRoutingTable(s, r);
  }
  /** A table seeded with initial routes (bootstrap; see CONTENT-IMPLEMENTATION.md). */
  static seed(routes: Partial<Record<AiTaskKind, AiRoute>>, by: ActorRef, at: Date): AiRoutingTable {
    const entries: AiRoutingTableState["routes"] = {};
    for (const [k, r] of Object.entries(routes) as [AiTaskKind, AiRoute][]) entries[k] = { route: r, setBy: by, setAt: at };
    return new AiRoutingTable({ id: AiRoutingTable.ID, routes: entries, shadows: {} }, 0);
  }

  routeFor(kind: AiTaskKind): AiRoute | undefined {
    return this.state.routes[kind]?.route;
  }
  shadowFor(kind: AiTaskKind): { route: AiRoute; sampleRate: number } | undefined {
    const s = this.state.shadows[kind];
    return s && s.sampleRate > 0 ? { route: s.route, sampleRate: s.sampleRate } : undefined;
  }

  setRoute(kind: AiTaskKind, route: AiRoute, by: ActorRef, at: Date): void {
    this.state.routes[kind] = { route, setBy: by, setAt: at };
  }

  setShadow(kind: AiTaskKind, shadow: { route: AiRoute; sampleRate: number } | null, by: ActorRef, at: Date): void {
    if (shadow === null) {
      delete this.state.shadows[kind];
      return;
    }
    invariant(shadow.sampleRate >= 0 && shadow.sampleRate <= 1, "error.ai_route.sample_rate");
    this.state.shadows[kind] = { route: shadow.route, sampleRate: shadow.sampleRate, setBy: by, setAt: at };
  }
}
