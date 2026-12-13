import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";

export interface SeriesState {
  id: string;
  name: string;
  logoRef: string | null;
  notes: string;
}

/** A named series of textbooks as parents know it (Platinum, Kollig, Via Afrika…). No publisher. */
export class Series extends AggregateRoot<SeriesState> {
  static restore(s: SeriesState, r: number): Series {
    return new Series(s, r);
  }
  static register(id: string, name: string, logoRef: string | null = null, notes = ""): Series {
    return new Series({ id, name: Series.normaliseName(name), logoRef, notes }, 0);
  }
  /** Names are unique after trimming and collapsing spaces, compared case-insensitively. */
  static normaliseName(name: string): string {
    const n = name.trim().replace(/\s+/g, " ");
    invariant(n.length > 0, "error.series.name_empty");
    return n;
  }
  static nameKey(name: string): string {
    return Series.normaliseName(name).toLocaleLowerCase("af");
  }
  get name() {
    return this.state.name;
  }
  edit(change: { name?: string; logoRef?: string | null; notes?: string }): void {
    if (change.name !== undefined) this.state.name = Series.normaliseName(change.name);
    if (change.logoRef !== undefined) this.state.logoRef = change.logoRef;
    if (change.notes !== undefined) this.state.notes = change.notes;
  }
}
