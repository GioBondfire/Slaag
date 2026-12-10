import { InMemoryTables } from "../../shared/adapters/fakes/in-memory-tables.js";
import { InMemoryUnitOfWork } from "../../shared/adapters/fakes/in-memory-unit-of-work.js";
import { FixedClock, SequenceRandom } from "../../shared/adapters/fakes/fakes.js";
import type { Actor, UserId } from "../../shared/kernel/actor.js";
import { sequentialIds } from "../../shared/kernel/ids.js";
import { contentEventHandlers } from "../adapters/inbound/event-handlers/index.js";
import { FakeContentAI, type FakeResponders } from "../adapters/outbound/fakes/fake-content-ai.js";
import { FakeEvalRuns, fakePageRenderer, InMemoryMediaStore, InMemorySourceRepository } from "../adapters/outbound/fakes/fake-outbound.js";
import { inMemoryContentRepositories } from "../adapters/outbound/fakes/in-memory-content-repositories.js";
import { inMemoryReadModels } from "../adapters/outbound/fakes/in-memory-read-models.js";
import { createContentApplication } from "../application/content-application.js";
import type { ContentRepositories } from "../application/ports/repositories.js";
import type { ContentEventHandler } from "../adapters/inbound/event-handlers/types.js";

export const curator: Actor = { kind: "staff", userId: "u_curator" as UserId, roles: ["content_curator"] };
export const admin: Actor = { kind: "staff", userId: "u_admin" as UserId, roles: ["system_administrator"] };
export const system: Actor = { kind: "system", process: "test" };
export const parent = (userId = "u_parent", brandId = "brand_1"): Actor => ({ kind: "customer", userId: userId as UserId, role: "parent", brandId });

/**
 * Content wired entirely to fakes, with the outbox drained through the real event handlers:
 * the in-process equivalent of apps/worker for use-case and flow tests.
 */
export function contentHarness(responders: FakeResponders = {}, random: number[] = [0.99]) {
  const tables = new InMemoryTables();
  const uow = new InMemoryUnitOfWork<{ content: ContentRepositories }>(tables, (t) => ({ content: inMemoryContentRepositories(t) }));
  const ai = new FakeContentAI(responders);
  const sources = new InMemorySourceRepository();
  const media = new InMemoryMediaStore();
  const evalRuns = new FakeEvalRuns();
  const clock = new FixedClock();
  const deps = {
    uow,
    clock,
    ids: sequentialIds(),
    ai,
    media,
    sources,
    renderer: fakePageRenderer,
    random: new SequenceRandom(random),
    evalRuns,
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

  return { content, deps, tables, uow, ai, sources, media, evalRuns, clock, repos: () => uow.repos.content, drainEvents, settle };
}

export type ContentHarness = ReturnType<typeof contentHarness>;
