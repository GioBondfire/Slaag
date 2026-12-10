import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import type { MicroUsd } from "../../../shared/kernel/money.js";
import type { AnchorPreference } from "../../public/catalogue-contract/anchor-preference.js";
import type { QuestionType } from "../../public/catalogue-contract/question-types.js";
import { contentEvent } from "../events.js";
import type { Basis } from "./basis-policy.js";
import type { FactSelection } from "./fact-selection.js";

export type GenerationMode = "generate_more" | "regenerate";
export type Urgency = "batch" | "real_time";

export interface GenerationOptions {
  /** Per-fact overrides of the default count. */
  countOverrides: Record<string, number>;
  /** Question types to include (empty = defaults by fact type). */
  types: QuestionType[];
  basis: Basis;
  anchorPreference?: AnchorPreference;
}

/** One unit of generation: one fact (or fact group) written from anchors in one source. */
export interface GenerationUnit {
  key: string;
  sourceDocumentId: string;
  factIds: string[];
  anchorIds: string[];
  count: number;
  types: QuestionType[];
  basis: Basis;
}

export interface SourceCounts {
  created: number;
  droppedDuplicate: number;
  droppedInvalid: number;
  /** Model answer contained something beyond the source facts (AC-C15a). */
  droppedModelAnswer: number;
}

export interface GenerationRunState {
  id: string;
  startedBy: ActorRef;
  startedAt: Date;
  selection: FactSelection;
  mode: GenerationMode;
  options: GenerationOptions;
  urgency: Urgency;
  units: GenerationUnit[];
  recordedUnitKeys: string[];
  perSource: Record<string, SourceCounts>;
  costMicroUsd: MicroUsd;
  /** Routes used (provider, model, prompt version) as recorded per task. */
  routes: string[];
  status: "running" | "completed";
  completedAt: Date | null;
}

const emptyCounts = (): SourceCounts => ({ created: 0, droppedDuplicate: 0, droppedInvalid: 0, droppedModelAnswer: 0 });

/**
 * A generation run (AC-C12, C17): started only by a curator, over a fact selection, logging
 * who, when, selection, mode, options, counts and cost.
 */
export class GenerationRun extends AggregateRoot<GenerationRunState> {
  static restore(state: GenerationRunState, revision: number): GenerationRun {
    return new GenerationRun(state, revision);
  }

  static start(
    id: string,
    s: { startedBy: ActorRef; selection: FactSelection; mode: GenerationMode; options: GenerationOptions; urgency: Urgency; units: GenerationUnit[] },
    at: Date,
  ): GenerationRun {
    invariant(s.units.length > 0, "error.generation.nothing_selected");
    const keys = new Set(s.units.map((u) => u.key));
    invariant(keys.size === s.units.length, "error.generation.duplicate_unit");
    const perSource: Record<string, SourceCounts> = {};
    for (const u of s.units) perSource[u.sourceDocumentId] ??= emptyCounts();
    return new GenerationRun(
      { id, ...s, startedAt: at, recordedUnitKeys: [], perSource, costMicroUsd: 0, routes: [], status: "running", completedAt: null },
      0,
    );
  }

  get mode(): GenerationMode {
    return this.state.mode;
  }
  get units(): readonly GenerationUnit[] {
    return this.state.units;
  }
  get status() {
    return this.state.status;
  }
  get perSource(): Readonly<Record<string, SourceCounts>> {
    return this.state.perSource;
  }
  unit(key: string): GenerationUnit {
    const u = this.state.units.find((x) => x.key === key);
    invariant(u, "error.generation.unknown_unit", { key });
    return u;
  }

  isRecorded(unitKey: string): boolean {
    return this.state.recordedUnitKeys.includes(unitKey);
  }

  /** Idempotent per unit: a unit's result is counted once. Returns false if already recorded. */
  recordUnit(unitKey: string, counts: Partial<SourceCounts>, cost: MicroUsd, route: string | null): boolean {
    invariant(this.state.status === "running", "error.generation.not_running");
    if (this.isRecorded(unitKey)) return false;
    const u = this.unit(unitKey);
    const c = (this.state.perSource[u.sourceDocumentId] ??= emptyCounts());
    c.created += counts.created ?? 0;
    c.droppedDuplicate += counts.droppedDuplicate ?? 0;
    c.droppedInvalid += counts.droppedInvalid ?? 0;
    c.droppedModelAnswer += counts.droppedModelAnswer ?? 0;
    this.state.costMicroUsd += cost;
    if (route && !this.state.routes.includes(route)) this.state.routes.push(route);
    this.state.recordedUnitKeys.push(unitKey);
    return true;
  }

  get allUnitsRecorded(): boolean {
    return this.state.units.every((u) => this.state.recordedUnitKeys.includes(u.key));
  }

  /** Completes once every unit is recorded; emits GenerationRunCompleted. */
  complete(at: Date): void {
    if (this.state.status === "completed") return;
    invariant(this.allUnitsRecorded, "error.generation.units_pending");
    this.state.status = "completed";
    this.state.completedAt = at;
    const perSource = Object.fromEntries(Object.entries(this.state.perSource).map(([k, v]) => [k, { created: v.created }]));
    this.raise(contentEvent("GenerationRunCompleted", at, { generationRunId: this.id, perSource }));
  }
}
