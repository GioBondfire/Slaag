/**
 * @slaag/core/content: the public interface for other contexts, plus createContentApplication for
 * composition roots (apps/backoffice, apps/worker). Nothing else in content/ is importable.
 */
export * from "./public/index.js";
export { type ContentApplication, createContentApplication } from "./application/content-application.js";
export type { ContentAdapters } from "./application/deps.js";
