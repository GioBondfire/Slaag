import type { PositionType } from "../../domain/facts/value-objects/index.js";

/** Optional filter on anchor position types for a prep or generation run (e.g. margin keywords only). */
export interface AnchorPreference {
  positionTypes: PositionType[];
}
