import { InMemoryTables } from "../../shared/adapters/fakes/in-memory-tables.js";
import { InMemoryUnitOfWork } from "../../shared/adapters/fakes/in-memory-unit-of-work.js";
import { FixedClock, SequenceRandom } from "../../shared/adapters/fakes/fakes.js";
import type { Actor, ChildActor, ParentActor, UserId } from "../../shared/kernel/actor.js";
import { sequentialIds } from "../../shared/kernel/ids.js";
import { contentEventHandlers } from "../adapters/inbound/event-handlers/index.js";
import { FakeContentAI, type FakeResponders } from "../adapters/outbound/fakes/fake-content-ai.js";
import { fakePageRenderer, InMemoryMediaStore, InMemorySourceRepository } from "../adapters/outbound/fakes/fake-outbound.js";
import { inMemoryContentRepositories } from "../adapters/outbound/fakes/in-memory-content-repositories.js";
import { inMemoryReadModels } from "../adapters/outbound/fakes/in-memory-read-models.js";
import { createContentApplication } from "../application/content-application.js";
import type { ContentRepositories } from "../application/ports/repositories.js";
import type { ContentEventHandler } from "../adapters/inbound/event-handlers/types.js";

export const curator: Actor = { kind: "staff", userId: "u_curator" as UserId, permissions: ["content_curator"] };
export const admin: Actor = { kind: "staff", userId: "u_admin" as UserId, permissions: ["system_administrator"] };
export const system: Actor = { kind: "system", process: "test" };
/** A parent of the account `acc_<userId>`, whose one child is `child_<userId>`. */
export const parent = (userId = "u_parent", brandId = "brand_1"): ParentActor => ({
  kind: "parent",
  userId: userId as UserId,
  accountId: `acc_${userId}`,
  brandId,
  owner: true,
  signInId: `sign_in_${userId}`,
  authenticatedAt: new Date("2027-01-10T08:00:00Z"),
  method: "password",
  app: "web",
  children: [`child_${userId}` as UserId],
});
export const child = (parentId = "u_parent", brandId = "brand_1"): ChildActor => ({
  kind: "child",
  userId: `child_${parentId}` as UserId,
  accountId: `acc_${parentId}`,
  brandId,
  via: { method: "linkedDevice", deviceId: "dev_1" },
});

/**
 * Content wired entirely to fakes, with the outbox drained through the real event handlers:
 * the in-process equivalent of apps/worker for use-case and flow tests.
 */
export function contentHarness(responders: FakeResponders = {}, random: number[] = [0.99]) {
  const tables = new InMemoryTables();
  const uow = new InMemoryUnitOfWork<{ content: ContentRepositories }>(tables, (t) => ({ content: inMemoryContentRepositories(t) }));
  const ai = new FakeContentAI(responders);
  const sources = new InMemorySourceRepository();
  const clock = new FixedClock();
  const media = new InMemoryMediaStore(() => clock.now());
  const deps = {
    uow,
    clock,
    ids: sequentialIds(),
    ai,
    media,
    sources,
    renderer: fakePageRenderer,
    random: new SequenceRandom(random),
    reads: inMemoryReadModels(tables),
  };
  const content = createContentApplication(deps);
  const handlers = contentEventHandlers(content);
  let delivered = 0;

  /** Delivers outbox events to the handlers until none are left. Returns how many were handled. */
  async function drainEvents(): Promise<number> {
    let handled = 0;
    while (delivered < uow.outbox.delivered.length) {
      const event = uow.outbox.delivered[delivered++];
      if (!event) break;
      for (const h of (handlers[event.type as keyof typeof handlers] ?? []) as ContentEventHandler[]) await h(event as never);
      handled++;
    }
    return handled;
  }

  /** Runs the worker loop (events, then AI collection) until nothing changes. */
  async function settle(maxRounds = 50): Promise<void> {
    for (let i = 0; i < maxRounds; i++) {
      const events = await drainEvents();
      const { collected, recorded } = await content.collectAiResults({ actor: system });
      if (events === 0 && collected === 0 && recorded === 0) return;
    }
    throw new Error("harness did not settle");
  }

  return { content, deps, tables, uow, ai, sources, media, clock, repos: () => uow.repos.content, drainEvents, settle };
}

export type ContentHarness = ReturnType<typeof contentHarness>;
