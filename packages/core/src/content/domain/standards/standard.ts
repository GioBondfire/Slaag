import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import type { Openness } from "../sources/openness.js";

export interface StandardState {
  id: string;
  name: string;
  /** Level names from the top, e.g. subject > grade > term/theme > topic > subtopic. */
  levelNames: string[];
  /** How deep textbooks are mapped (1-based level). */
  mappingDepth: number;
  openness: Openness;
}

/** A curriculum or industry standard (e.g. CAPS). No versions: a material revision is a separate standard. */
export class Standard extends AggregateRoot<StandardState> {
  static restore(s: StandardState, r: number): Standard {
    return new Standard(s, r);
  }
  static register(id: string, s: Omit<StandardState, "id">): Standard {
    invariant(s.name.trim().length > 0, "error.standard.name_empty");
    invariant(s.levelNames.length >= 1, "error.standard.levels");
    invariant(Number.isInteger(s.mappingDepth) && s.mappingDepth >= 1 && s.mappingDepth <= s.levelNames.length, "error.standard.mapping_depth");
    return new Standard({ id, ...s }, 0);
  }
  get mappingDepth() {
    return this.state.mappingDepth;
  }
  get levelCount() {
    return this.state.levelNames.length;
  }
}
