import type { MediaStore } from "../../application/ports/media-store.js";
import type { PageRenderer, SourceRepository } from "../../application/ports/source-repository.js";

/**
 * Placeholders for the file adapters not built in the first pass (Google Drive source
 * repository, Cloudflare R2 media store, PDF/image page renderer). Every call fails clearly, so the
 * apps start and every step that needs no files works (CONTENT-IMPLEMENTATION.md › stubbed).
 */
export class NotConfigured extends Error {
  constructor(what: string) {
    super(`${what} is not configured in this build`);
  }
}
const fail = (what: string) => async (): Promise<never> => {
  throw new NotConfigured(what);
};

export const unconfiguredMediaStore: MediaStore = {
  putPrivate: fail("media store (R2)"),
  crop: fail("media store (R2)"),
  signedStaffUrl: fail("media store (R2)"),
  publish: fail("media store (R2)"),
  unpublish: fail("media store (R2)"),
  publicUrl: (): never => {
    throw new NotConfigured("media store (R2)");
  },
};
export const unconfiguredSourceRepository: SourceRepository = { fetch: fail("source repository (Drive)"), revisionOf: fail("source repository (Drive)") } as SourceRepository;
export const unconfiguredPageRenderer: PageRenderer = { render: fail("page renderer") };
