import type { Deps } from "../deps.js";

/**
 * The catalogue reads behind public/ ContentCatalogue: resolveScope, sessionBundle, lineage. No
 * actor check here: the published interface is called in-process by Prep, which has already
 * authorised the learner; the brand licence check is part of every read.
 */
export const catalogueReads = (deps: Deps) => deps.reads.catalogue;
