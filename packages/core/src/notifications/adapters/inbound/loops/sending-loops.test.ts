import { afterEach, expect, it, vi } from "vitest";
import { LANES } from "../../../domain/contract/alert-types.js";
import type { NotificationsForWorker } from "../../../public/for-worker.js";
import { type SendingLoops, startSendingLoops } from "./sending-loops.js";

let loops: SendingLoops | undefined;
afterEach(() => loops?.stop());

/** Only what the loops call. Each lane has one endless supply of work. */
const worker = (over: Partial<NotificationsForWorker>) =>
  ({ planDueNotices: async () => 0, claimDueDeliveries: async () => [], sendClaimed: async () => {}, sendingLimit: () => 3, ...over }) as unknown as NotificationsForWorker;

it("a slow lane keeps to its limit and holds up no other", async () => {
  let running = 0;
  let most = 0;
  const release: (() => void)[] = [];
  const sent: string[] = [];
  loops = startSendingLoops(
    worker({
      claimDueDeliveries: async ({ lane, limit }) => (lane === "bulk" || (lane === "urgent" && sent.length < 5) ? Array.from({ length: Math.min(limit, 2) }, () => ({ deliveryId: lane, token: "t" })) : []),
      sendClaimed: async ({ deliveryId }) => {
        if (deliveryId === "urgent") return void sent.push(deliveryId);
        most = Math.max(most, ++running);
        await new Promise<void>((r) => release.push(r));
        running--;
      },
    }),
    () => {},
    2,
  );
  await vi.waitFor(() => expect(sent.length).toBeGreaterThanOrEqual(5));
  await vi.waitFor(() => expect(running).toBe(3));
  expect(most).toBe(3);
  const stopped = loops.stop();
  let ended = false;
  void stopped.then(() => {
    ended = true;
  });
  await new Promise((r) => setTimeout(r, 10));
  expect(ended).toBe(false); // waits for the sends in progress
  for (const r of release) r();
  await stopped;
});

it("claims nothing while the provider is down, and a failing loop goes on", async () => {
  const claimed: string[] = [];
  const problems: string[] = [];
  let failures = 0;
  loops = startSendingLoops(
    worker({
      sendingLimit: (lane) => (lane === "push" ? 0 : 1),
      claimDueDeliveries: async ({ lane }) => {
        claimed.push(lane);
        if (lane === "urgent" && failures++ < 2) throw new TypeError("secret detail");
        return [];
      },
    }),
    (what, error) => problems.push(`${what}: ${error}`),
    2,
  );
  await vi.waitFor(() => expect(failures).toBeGreaterThan(3));
  expect(claimed).not.toContain("push");
  expect(problems).toEqual(["the urgent loop failed: TypeError", "the urgent loop failed: TypeError"]);
});

it("a stopped loop shows in the heartbeats, while the others go on (N30)", async () => {
  loops = startSendingLoops(worker({ claimDueDeliveries: ({ lane }) => (lane === "standard" ? new Promise<never>(() => {}) : Promise.resolve([])) }), () => {}, 2);
  const before = Date.now();
  await vi.waitFor(() => expect(loops?.heartbeats().bulk).toBeGreaterThan(before + 20));
  expect(Object.keys(loops.heartbeats())).toEqual(["plan", ...LANES]);
  expect(loops.heartbeats().standard).toBeLessThanOrEqual(before + 5);
  loops = undefined; // its claim never ends
});
