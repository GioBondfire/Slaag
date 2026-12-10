import type { EvalRunReads } from "../../../application/ports/eval-runs.js";
import type { MediaAudience, MediaStore } from "../../../application/ports/media-store.js";
import type { PageRenderer, SourceRepository } from "../../../application/ports/source-repository.js";
import type { AiTaskKind } from "../../../domain/ingestion/ai-routing-table.js";
import { type AiRoute, routeKey } from "../../../domain/ingestion/provenance.js";

/** Media store keeping bytes in memory; refs are sequential, URLs say who they are for. */
export class InMemoryMediaStore implements MediaStore {
  readonly objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  private n = 0;
  async put(content: Uint8Array, contentType: string): Promise<string> {
    const ref = `media_${++this.n}`;
    this.objects.set(ref, { bytes: content, contentType });
    return ref;
  }
  async urlFor(ref: string, audience: MediaAudience): Promise<string> {
    return `https://media.test/${audience}/${ref}`;
  }
  async crop(imageRef: string, region: { x: number; y: number; width: number; height: number }): Promise<string> {
    const ref = `${imageRef}_crop_${region.x}_${region.y}`;
    this.objects.set(ref, { bytes: new Uint8Array(), contentType: "image/png" });
    return ref;
  }
}

/** Source repository with files registered by the test: fileId → revision and page count. */
export class InMemorySourceRepository implements SourceRepository {
  readonly files = new Map<string, { revision: string; pages: number }>();
  add(fileId: string, pages: number, revision = "rev1"): void {
    this.files.set(fileId, { revision, pages });
  }
  async fetch(fileId: string, revision: string) {
    const f = this.files.get(fileId);
    if (!f || f.revision !== revision) throw new Error(`file ${fileId}@${revision} not found`);
    return { bytes: new TextEncoder().encode(`pages:${f.pages}`), contentType: "application/pdf" };
  }
  async revisionOf(fileId: string): Promise<string> {
    const f = this.files.get(fileId);
    if (!f) throw new Error(`file ${fileId} not found`);
    return f.revision;
  }
}

/** Renders the fake PDF ("pages:N") into N single pages. */
export const fakePageRenderer: PageRenderer = {
  async render(pdf) {
    const n = Number(new TextDecoder().decode(pdf).split(":")[1] ?? 0);
    return Array.from({ length: n }, (_, i) => ({ fileIndex: i, spreadHalf: null, image: new Uint8Array([i]), contentType: "image/png" }));
  },
};

/** Evaluation runs: a set of passing (kind, route) pairs. */
export class FakeEvalRuns implements EvalRunReads {
  readonly passing = new Map<string, string>();
  pass(kind: AiTaskKind, route: AiRoute, runId = "eval_1"): void {
    this.passing.set(`${kind}|${routeKey(route)}`, runId);
  }
  async passingRun(kind: AiTaskKind, route: AiRoute): Promise<string | null> {
    return this.passing.get(`${kind}|${routeKey(route)}`) ?? null;
  }
}
