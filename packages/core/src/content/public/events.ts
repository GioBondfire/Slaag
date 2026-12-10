import type { ContentEvent } from "../domain/events.js";

/** Content events other contexts consume (published language). */
export type FactsMerged = ContentEvent<"FactsMerged">;
export type FactSplit = ContentEvent<"FactSplit">;
export type BrandContentLicenceChanged = ContentEvent<"BrandContentLicenceChanged">;

export const PUBLISHED_CONTENT_EVENTS = ["FactsMerged", "FactSplit", "BrandContentLicenceChanged"] as const;
