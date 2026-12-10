/**
 * @slaag/core/content: Content's published interface (R19). Any context (Prep, Account) may import
 * it; it holds only public/: the ContentCatalogue, the catalogue contract and published events.
 * Composition roots use @slaag/core/content/server; apps/worker uses @slaag/core/content/worker.
 */
export * from "./public/index.js";
