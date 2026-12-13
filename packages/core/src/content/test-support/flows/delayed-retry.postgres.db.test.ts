import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { curator, system } from "../harness.js";
import { postgresContentHarness, resetDatabase } from "../postgres-harness.js";
import { happyResponders, textbookWithIndex, uploadPages } from "./flow-fixtures.js";

const url = process.env.DATABASE_URL;

/** A transient failure waits RetryPolicy's delay in page_versions.failure_retry_at, then the sweep retries it. */
describe.skipIf(!url)("delayed automatic retry on PostgreSQL", () => {
  const responders = happyResponders();
  const ok = responders.page_reading;
  let calls = 0;
  responders.page_reading = (input, id) => (++calls === 1 ? { fail: "transient_ai", reason: "overloaded" } : (ok as NonNullable<typeof ok>)(input, id));
  const h = url ? postgresContentHarness(url, responders) : undefined;
  beforeAll(async () => resetDatabase(h!.db));
  afterAll(async () => h?.pool.end());

  it("stores the retry time and resubmits only once it is due", async () => {
    const { sourceDocumentId } = await textbookWithIndex(h!);
    await uploadPages(h!, sourceDocumentId, "file_1", 1);
    const [failed] = await h!.repos().pageVersions.listCurrentBySource(sourceDocumentId);
    expect(failed?.failure?.retryAt).toEqual(new Date(h!.clock.now().getTime() + 60_000));
    expect(await h!.repos().pageVersions.listDueRetryIds(h!.clock.now(), 10)).toEqual([]);

    h!.clock.advance(60_000);
    expect(await h!.repos().pageVersions.listDueRetryIds(h!.clock.now(), 10)).toEqual([failed?.id]);
    expect(await h!.content.runDueRetries({ actor: system })).toEqual({ retried: 1, waitingOnPause: 0 });
    await h!.settle();
    const pv = await h!.repos().pageVersions.load(failed?.id as string);
    expect(pv.pipelineState).toBe("in_review");
    expect(pv.failure).toBeNull();
    expect(await h!.repos().pageVersions.listDueRetryIds(h!.clock.now(), 10)).toEqual([]);
  });
});

/** A failed render is stored on the upload (uploads.render_*), listed in the pipeline status, and retried by the sweep. */
describe.skipIf(!url)("delayed render retry on PostgreSQL", () => {
  const h = url ? postgresContentHarness(url, happyResponders()) : undefined;
  beforeAll(async () => resetDatabase(h!.db));
  afterAll(async () => h?.pool.end());

  it("stores the render failure on the upload and renders once the retry is due", async () => {
    const { sourceDocumentId } = await textbookWithIndex(h!);
    h!.sources.add("file_1", 2);
    const { uploadId } = await h!.content.registerUpload({ actor: curator, sourceDocumentId, sourceFileId: "file_1" });
    h!.sources.unavailableFor = 1;
    await h!.settle();
    const failed = await h!.repos().uploads.load(uploadId);
    expect(failed.renderAttempts).toBe(1);
    expect(failed.renderFailure).toEqual({ reason: "Drive unavailable", retryable: true, at: h!.clock.now(), retryAt: new Date(h!.clock.now().getTime() + 60_000) });
    const status = await h!.content.queries.pipelineStatus({ actor: curator, filter: { sourceDocumentId } });
    expect(status[0]?.failures).toEqual([
      { pageVersionId: null, uploadId, step: "render", reason: "Drive unavailable", kind: "free", attempts: 1, retryable: true, retryAt: new Date(h!.clock.now().getTime() + 60_000) },
    ]);
    expect(await h!.repos().uploads.listDueRenderRetryIds(h!.clock.now(), 10)).toEqual([]);

    h!.clock.advance(60_000);
    expect(await h!.repos().uploads.listDueRenderRetryIds(h!.clock.now(), 10)).toEqual([uploadId]);
    expect(await h!.content.runDueRetries({ actor: system })).toEqual({ retried: 1, waitingOnPause: 0 });
    await h!.settle();
    const after = await h!.content.queries.pipelineStatus({ actor: curator, filter: { sourceDocumentId } });
    expect(after[0]?.countsByState).toEqual({ in_review: 2 });
    expect(after[0]?.failures).toEqual([]);
    expect((await h!.repos().uploads.load(uploadId)).renderFailure).toBeNull();
  });
});
