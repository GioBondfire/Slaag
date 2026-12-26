import { generateKeyPairSync, randomBytes } from "node:crypto";
import { OutboxRelay } from "@slaag/core/shared/adapters";
import { afterAll, beforeAll, expect, it } from "vitest";
import { compose, type WorkerDeps } from "./composition.js";
import { registerContent } from "./content/register.js";
import { registerIdentity } from "./identity/register.js";
import { mergeHandlers } from "./merge-handlers.js";

/** The worker on its real composition: jobs registered, Account's events reaching Identity through the relay. */
let deps: WorkerDeps | undefined;
const key32 = () => randomBytes(32).toString("base64");

beforeAll(async () => {
  if (!process.env.DATABASE_URL) return;
  deps = await compose({
    ...process.env,
    IDENTITY_HASH_KEY: key32(),
    IDENTITY_SEAL_KEY: key32(),
    IDENTITY_SIGN_IN_SECRET: key32(),
    IDENTITY_SIGNING_KEYS: JSON.stringify([{ id: "k", state: "current", since: new Date().toISOString(), privateJwk: generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }) }]),
    IDENTITY_SITES: JSON.stringify({ brands: { slaag: { origin: "https://slaag.test" } }, backOffice: { origin: "https://office.test" } }),
  });
});
afterAll(async () => {
  await deps?.boss.stop({ graceful: false });
  await deps?.pool.end();
});

it.skipIf(!process.env.DATABASE_URL)("relays Account's ChildRemoved to Identity, and schedules Identity's jobs", async () => {
  const { pool, db, identity } = deps!;
  await pool.query("truncate system.outbox");
  const content = await registerContent(deps!);
  const { handlers } = await registerIdentity(deps!);
  const child = await identity.forAccount.createChildUser();
  await pool.query("insert into system.outbox (event_id, context, type, order_key, payload, occurred_at) values ($1, 'account', 'ChildRemoved', $2, $3, now())", [
    crypto.randomUUID(),
    `child:${child}`,
    JSON.stringify({ childId: child, accountId: "acc" }),
  ]);
  const relay = new OutboxRelay(db, mergeHandlers(content.handlers, handlers));
  expect((await relay.relayOnce()).failed).toBe(0);
  const { rows } = await pool.query("select removed_at from identity.users where id = $1", [child]);
  expect(rows[0].removed_at).toBeInstanceOf(Date);
  const schedules = await deps!.boss.getSchedules();
  expect(schedules.map((s) => s.name).filter((n) => n.startsWith("identity.")).sort()).toEqual(["identity.check-signing-keys", "identity.purge-expired-secrets"]);
});
