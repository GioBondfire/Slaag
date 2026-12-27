import { SYSTEM } from "../../../../shared/kernel/actor.js";
import { type Lane, LANES } from "../../../domain/contract/alert-types.js";
import { errorName } from "../../../application/ports/operations.js";
import type { NotificationsForWorker } from "../../../public/for-worker.js";

export type LoopName = "plan" | Lane;
export interface SendingLoops {
  /** Claims nothing more, and lets the sends in progress finish. */
  stop(): Promise<void>;
  /** When each loop last came round, in milliseconds since the epoch: monitoring raises the alarm (N30). */
  heartbeats(): Record<LoopName, number>;
}

const IDLE_MS = 1_000;
const actor = SYSTEM("notifications-loops");

/**
 * The planning loop and one sending loop per lane, each on its own (N15): a slow provider or a
 * failing lane holds up nothing else. A lane claims only as many rows as it can start at once.
 */
export function startSendingLoops(forWorker: NotificationsForWorker, log: (what: string, error: string) => void, idleMs = IDLE_MS): SendingLoops {
  let stopping = false;
  const sleepers = new Set<() => void>();
  const heartbeats = Object.fromEntries((["plan", ...LANES] as const).map((n) => [n, Date.now()])) as Record<LoopName, number>;

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      if (stopping) return resolve();
      const done = () => {
        clearTimeout(timer);
        sleepers.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      sleepers.add(done);
    });

  /** Runs `round` until stopping; it says whether there may be more to do at once. */
  const loop = async (name: LoopName, round: () => Promise<boolean>) => {
    while (!stopping) {
      let more = false;
      try {
        more = await round();
        heartbeats[name] = Date.now();
      } catch (err) {
        log(`the ${name} loop failed`, errorName(err));
      }
      if (!more) await sleep(idleMs);
    }
  };

  const lane = async (name: Lane) => {
    const inFlight = new Set<Promise<void>>();
    await loop(name, async () => {
      const free = forWorker.sendingLimit(name) - inFlight.size;
      if (free <= 0) {
        // Full, or its provider is down.
        await Promise.race([sleep(idleMs), ...inFlight]);
        return inFlight.size > 0;
      }
      const claims = await forWorker.claimDueDeliveries({ actor, lane: name, limit: free });
      for (const claim of claims) {
        const sending: Promise<void> = forWorker.sendClaimed(claim).finally(() => inFlight.delete(sending));
        inFlight.add(sending);
      }
      return claims.length > 0;
    });
    await Promise.all(inFlight);
  };

  const running = [loop("plan", async () => (await forWorker.planDueNotices({ actor })) > 0), ...LANES.map(lane)];
  return {
    async stop() {
      stopping = true;
      for (const wake of [...sleepers]) wake();
      await Promise.all(running);
    },
    heartbeats: () => ({ ...heartbeats }),
  };
}
