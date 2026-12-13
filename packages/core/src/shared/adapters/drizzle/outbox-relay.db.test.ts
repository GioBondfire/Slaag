import { systemSchema } from "@slaag/db";
import { drizzle, eq, inArray, sql } from "@slaag/db/orm";
import { Pool } from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { DeliveredEvent } from "../../ports/event-publisher.js";
import { OutboxRelay, type RelayLog } from "./outbox-relay.js";
import type { Db } from "./types.js";

const url = process.env.DATABASE_URL;

/** The relay's failure handling: per-key order, back-off, parking, and logging. */
describe.skipIf(!url)("OutboxRelay on PostgreSQL", () => {
  const pool = url ? new Pool({ connectionString: url, max: 4 }) : undefined;
  const db = (pool ? drizzle(pool) : undefined) as unknown as Db;
  const o = systemSchema.outbox;
  afterAll(async () => pool?.end());
  beforeEach(async () => {
    await db.execute(sql`delete from system.outbox where event_id like 'relay-test:%'`);
    // Rows from other suites must not get in the way: mark them relayed.
    await db.update(o).set({ relayedAt: new Date() }).where(sql`relayed_at is null`);
  });

  const add = (id: string, orderKey: string, type = "Ok") =>
    db.insert(o).values({ eventId: `relay-test:${id}`, context: "test", orderKey, type, payload: {}, occurredAt: new Date() });
  const row = async (id: string) => (await db.select().from(o).where(eq(o.eventId, `relay-test:${id}`)))[0]!;
  const quietLog = () => {
    const seen: string[] = [];
    const log: RelayLog = { retrying: (e) => seen.push(`retry ${e.eventId} #${e.attempts}`), parked: (e) => seen.push(`parked ${e.eventId}`) };
    return { log, seen };
  };
  const delivered: string[] = [];
  const handlers = {
    Ok: [async (e: DeliveredEvent) => void delivered.push(e.eventId)],
    Boom: [
      async () => {
        throw new Error("upload not found");
      },
    ],
  };
  beforeEach(() => void delivered.splice(0));

  it("a failing event holds back only its own key, and is logged", async () => {
    await add("a1", "upload:a", "Boom");
    await add("a2", "upload:a");
    await add("b1", "upload:b");
    await add("b2", "upload:b");
    const { log, seen } = quietLog();
    const relay = new OutboxRelay(db, handlers, { log, backoffMs: () => 60_000 });
    let passes = 0;
    while ((await relay.relayOnce()).relayed > 0) passes++;
    expect(delivered).toEqual(["relay-test:b1", "relay-test:b2"]); // b in order, a2 waits behind a1
    expect(passes).toBe(2); // one event per key per pass
    expect(seen).toEqual(["retry relay-test:a1 #1"]);
    const a1 = await row("a1");
    expect(a1.attempts).toBe(1);
    expect(a1.lastError).toBe("Error: upload not found");
    expect(a1.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now() + 50_000);
    expect((await row("a2")).relayedAt).toBeNull();
  });

  it("waits out the back-off before retrying", async () => {
    await add("a1", "upload:a", "Boom");
    const { log, seen } = quietLog();
    const relay = new OutboxRelay(db, handlers, { log, backoffMs: () => 60_000 });
    await relay.relayOnce();
    await relay.relayOnce();
    await relay.relayOnce();
    expect(seen).toEqual(["retry relay-test:a1 #1"]);
    expect((await row("a1")).attempts).toBe(1);
  });

  it("parks an event after maxAttempts; its key then moves on", async () => {
    await add("a1", "upload:a", "Boom");
    await add("a2", "upload:a");
    const { log, seen } = quietLog();
    const relay = new OutboxRelay(db, handlers, { log, maxAttempts: 3, backoffMs: () => 0 });
    for (let i = 0; i < 5; i++) await relay.relayOnce();
    expect(seen).toEqual(["retry relay-test:a1 #1", "retry relay-test:a1 #2", "parked relay-test:a1"]);
    const a1 = await row("a1");
    expect(a1.parkedAt).not.toBeNull();
    expect(a1.relayedAt).toBeNull();
    expect(delivered).toEqual(["relay-test:a2"]);
  });

  it("two relays at once never deliver one key's events out of order or twice", async () => {
    for (let i = 1; i <= 20; i++) await add(`k${i}`, `key:${i % 4}`);
    const seen: string[] = [];
    const slow = { Ok: [async (e: DeliveredEvent) => void (await new Promise((r) => setTimeout(r, 5)), seen.push(e.eventId))] };
    const r1 = new OutboxRelay(db, slow);
    const r2 = new OutboxRelay(db, slow);
    for (let i = 0; i < 20; i++) await Promise.all([r1.relayOnce(5), r2.relayOnce(5)]);
    expect(seen.length).toBe(20);
    expect(new Set(seen).size).toBe(20);
    for (let k = 0; k < 4; k++) {
      const ofKey = seen.map((id) => Number(id.split(":k")[1])).filter((n) => n % 4 === k);
      expect(ofKey).toEqual([...ofKey].sort((a, b) => a - b));
    }
    const left = await db.select().from(o).where(inArray(o.eventId, seen));
    expect(left.every((r) => r.relayedAt !== null)).toBe(true);
  });
});
