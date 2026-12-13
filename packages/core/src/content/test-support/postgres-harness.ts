import { contentSchema, systemSchema } from "@slaag/db";
import { drizzle, sql } from "@slaag/db/orm";
import { Pool } from "pg";
import { DrizzleUnitOfWork } from "../../shared/adapters/drizzle/drizzle-unit-of-work.js";
import { type DeliveredEventHandler, OutboxRelay } from "../../shared/adapters/drizzle/outbox-relay.js";
import type { Db } from "../../shared/adapters/drizzle/types.js";
import { FixedClock, SequenceRandom } from "../../shared/adapters/fakes/fakes.js";
import { sequentialIds } from "../../shared/kernel/ids.js";
import { contentEventHandlers } from "../adapters/inbound/event-handlers/index.js";
import { drizzleReadModels } from "../adapters/outbound/drizzle-queries/read-models.js";
import { contentRepositories } from "../adapters/outbound/drizzle-repositories/index.js";
import { FakeContentAI, type FakeResponders } from "../adapters/outbound/fakes/fake-content-ai.js";
import { fakePageRenderer, InMemoryMediaStore, InMemorySourceRepository } from "../adapters/outbound/fakes/fake-outbound.js";
import { createContentApplication } from "../application/content-application.js";
import type { ContentHarness } from "./harness.js";
import { contentEventOrderKey } from "../domain/events.js";

/** Empties every content table and the outbox (tests only). */
export async function resetDatabase(db: Db): Promise<void> {
  const name = (t: unknown) => (t as Record<symbol, string>)[Symbol.for("drizzle:Name")];
  const tables = Object.values(contentSchema)
    .filter((t) => typeof t === "object" && t !== null && Symbol.for("drizzle:Name") in t)
    .map((t) => `content."${name(t)}"`);
  await db.execute(sql.raw(`truncate ${tables.join(", ")}, system.outbox cascade`));
  void systemSchema;
}

/**
 * The flow harness on PostgreSQL: Drizzle unit of work, repositories, read models and the outbox
 * relay, with ContentAI and the file adapters still faked. Same shape as `contentHarness`, so the
 * flow fixtures run unchanged.
 */
export function postgresContentHarness(url: string, responders: FakeResponders = {}, random: number[] = [0.99]) {
  const pool = new Pool({ connectionString: url, max: 4 });
  const db = drizzle(pool) as unknown as Db;
  const ai = new FakeContentAI(responders);
  const sources = new InMemorySourceRepository();
  const deps = {
    uow: new DrizzleUnitOfWork(db, (tx) => ({ content: contentRepositories(tx) }), "content", contentEventOrderKey),
    clock: new FixedClock(),
    ids: sequentialIds(),
    ai,
    media: new InMemoryMediaStore(),
    sources,
    renderer: fakePageRenderer,
    random: new SequenceRandom(random),
    reads: drizzleReadModels(db),
  };
  const content = createContentApplication(deps);
  const errors: unknown[] = [];
  const handlers = Object.fromEntries(
    Object.entries(contentEventHandlers(content)).map(([type, hs]) => [
      type,
      (hs as DeliveredEventHandler[]).map((h) => async (e: Parameters<DeliveredEventHandler>[0]) => {
        try {
          await h(e);
        } catch (err) {
          errors.push(err);
          throw err;
        }
      }),
    ]),
  );
  // A handler error fails the test at once (drainEvents rethrows it), so the relay need not log.
  const relay = new OutboxRelay(db, handlers, { log: { retrying: () => {}, parked: () => {} } });

  async function drainEvents(): Promise<number> {
    let handled = 0;
    for (;;) {
      const { relayed, failed, parked } = await relay.relayOnce();
      if (failed > 0 || parked > 0) throw errors.at(-1);
      if (relayed === 0) return handled;
      handled += relayed;
    }
  }
  async function settle(maxRounds = 50): Promise<void> {
    for (let i = 0; i < maxRounds; i++) {
      const events = await drainEvents();
      const { collected, recorded } = await content.collectAiResults({ actor: { kind: "system", process: "test" } });
      if (events === 0 && collected === 0 && recorded === 0) return;
    }
    throw new Error("harness did not settle");
  }

  const h = { content, deps, ai, sources, clock: deps.clock, db, pool, repos: () => contentRepositories(db), drainEvents, settle };
  return h as typeof h & ContentHarness;
}
