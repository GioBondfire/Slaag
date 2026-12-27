import { OutboxRelay } from "@slaag/core/shared/adapters";
import { compose } from "./composition.js";
import { registerContent } from "./content/register.js";
import { registerIdentity } from "./identity/register.js";
import { mergeHandlers } from "./merge-handlers.js";
import { registerNotifications, startNotifications } from "./notifications/register.js";

/** How often AI results are collected (a pg-boss schedule can run at most once a minute). */
const COLLECT_EVERY_MS = Number(process.env.AI_COLLECT_EVERY_MS ?? 5_000);

/** Sleeps that end at once on shutdown, so SIGTERM does not wait out a 5-second pause. */
const sleepers = new Set<() => void>();
const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      sleepers.delete(done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    sleepers.add(done);
  });

/**
 * The worker container: registers each context's jobs, relays the outbox, and collects AI results.
 * The relay, the collector and Notifications' sending each run in loops of their own, so a slow
 * provider call never holds up events.
 */
async function main(): Promise<void> {
  const deps = await compose();
  const content = await registerContent(deps);
  const identity = await registerIdentity(deps);
  const notifications = await registerNotifications(deps);
  const messages = startNotifications(deps);
  // v1: one relay in-process for every context's handlers (fan-out through pg-boss is left).
  const relay = new OutboxRelay(deps.db, mergeHandlers(content.handlers, identity.handlers, notifications.handlers));
  let stopping = false;

  // Outbox relay: poll quickly while events flow, back off when idle.
  const relayLoop = (async () => {
    while (!stopping) {
      let relayed = 0;
      try {
        relayed = (await relay.relayOnce()).relayed;
      } catch (err) {
        console.error("outbox relay failed", err);
      }
      await sleep(relayed > 0 ? 50 : 1000);
    }
  })();

  // AI results: every few seconds (returns at once when no task is outstanding). The minute
  // schedule registered in register.ts is the fallback if this loop stops.
  const collectLoop = (async () => {
    while (!stopping) {
      try {
        await content.collectAiResults();
      } catch (err) {
        console.error("AI result collection failed", err);
      }
      await sleep(COLLECT_EVERY_MS);
    }
  })();

  const stop = async () => {
    if (stopping) return;
    stopping = true;
    for (const wake of [...sleepers]) wake();
    await Promise.all([relayLoop, collectLoop, messages.stop()]);
    await deps.boss.stop({ graceful: true });
    await deps.pool.end();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
