import { compose } from "./composition.js";
import { registerContent } from "./content/register.js";

/** The worker container: registers each context's jobs and relays the outbox. */
async function main(): Promise<void> {
  const deps = await compose();
  const relays = [await registerContent(deps)];
  let stopping = false;
  const stop = async () => {
    stopping = true;
    await deps.boss.stop({ graceful: true });
    await deps.pool.end();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  // Outbox relay loop: poll quickly while events flow, back off when idle.
  while (!stopping) {
    let relayed = 0;
    for (const relay of relays) {
      try {
        relayed += (await relay.relayOnce()).relayed;
      } catch (err) {
        console.error("outbox relay failed", err);
      }
    }
    await new Promise((r) => setTimeout(r, relayed > 0 ? 50 : 1000));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
