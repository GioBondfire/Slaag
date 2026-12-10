import type { PageVersion } from "../../domain/sources/page-version.js";
import { Page } from "../../domain/sources/page.js";
import { type Ctx, commit, type Deps } from "../deps.js";

/**
 * Attaches a page version to its Page (source, edition label, printed number) once the number is
 * known; a newer version supersedes the current one (re-uploading a page replaces it, AC-C5).
 */
export async function attachToPage(ctx: Ctx, deps: Deps, pv: PageVersion): Promise<void> {
  if (pv.printedPageNumber === null || pv.pageId !== null) return;
  const r = ctx.repos.content;
  const pageId = Page.pageId(pv.sourceDocumentId, pv.editionLabel, pv.printedPageNumber);
  const page = (await r.pages.find(pageId)) ?? Page.create(pv.sourceDocumentId, pv.editionLabel, pv.printedPageNumber);
  const previous = page.addVersion(pv.id);
  pv.attachToPage(page.id);
  await commit(ctx, r.pages, page);
  if (previous) {
    const old = await r.pageVersions.load(previous);
    old.supersede(pv.id, deps.clock.now());
    await commit(ctx, r.pageVersions, old);
  }
}
