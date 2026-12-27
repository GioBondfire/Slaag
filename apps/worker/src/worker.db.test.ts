import { generateKeyPairSync, randomBytes } from "node:crypto";
import { OutboxRelay } from "@slaag/core/shared/adapters";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { compose, type WorkerDeps } from "./composition.js";
import { registerContent } from "./content/register.js";
import { registerIdentity } from "./identity/register.js";
import { mergeHandlers } from "./merge-handlers.js";
import { registerNotifications, startNotifications } from "./notifications/register.js";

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
    NOTIFICATIONS_HASH_KEY: key32(),
    NOTIFICATIONS_EMAIL_MODE: "log",
    NOTIFICATIONS_SENDERS: JSON.stringify({ brands: { slaag: { from: "Slaag <hallo@slaag.test>", origin: "https://slaag.test" } }, staff: { from: "Slaag <kantoor@slaag.test>", origin: "https://office.test" } }),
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

it.skipIf(!process.env.DATABASE_URL)("sends an invitation through the relay and the loops, and schedules only the jobs whose contexts exist", async () => {
  const { pool, db, identity } = deps!;
  await pool.query("truncate system.outbox, notifications.notices, notifications.deliveries, notifications.staff_actions cascade");
  await pool.query("truncate identity.users cascade");
  const { handlers } = await registerNotifications(deps!);
  // Prep, Account and Billing aren't built: nothing of theirs is listened to, except the ends of things.
  expect(Object.keys(handlers)).toEqual(expect.arrayContaining(["EmailVerificationRequested", "SourcePipelinePaused", "UserErased"]));
  expect(Object.keys(handlers)).not.toEqual(expect.arrayContaining(["SessionScheduled"]));
  const schedules = (await deps!.boss.getSchedules()).map((s) => s.name).filter((n) => n.startsWith("notifications."));
  expect(schedules).toHaveLength(2);

  const printed = vi.spyOn(console, "log").mockImplementation(() => {});
  const messages = startNotifications(deps!);
  try {
    await identity.forWorker.bootstrapFirstAdministrator({ actor: { kind: "system", process: "test" }, email: "admin@example.test", language: "af" });
    const relay = new OutboxRelay(db, handlers);
    while ((await relay.relayOnce()).relayed > 0);
    await vi.waitFor(async () => expect((await pool.query("select state from notifications.deliveries")).rows).toEqual([{ state: "sent" }]), { timeout: 8_000 });
    expect(printed.mock.calls.join("\n")).not.toContain("admin@example.test");
  } finally {
    await messages.stop();
    printed.mockRestore();
  }
});
