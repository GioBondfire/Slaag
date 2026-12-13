import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { system } from "../harness.js";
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
