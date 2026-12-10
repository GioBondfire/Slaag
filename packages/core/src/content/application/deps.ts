import type { IdGenerator } from "../../shared/kernel/ids.js";
import type { Clock } from "../../shared/ports/clock.js";
import type { DomainEvent } from "../../shared/ports/event-publisher.js";
import type { RandomSource } from "../../shared/ports/random.js";
import type { UnitOfWork, UnitOfWorkContext } from "../../shared/ports/unit-of-work.js";
import type { ContentAI } from "./ports/content-ai.js";
import type { EvalRunReads } from "./ports/eval-runs.js";
import type { MediaStore } from "./ports/media-store.js";
import type { ContentReadModels } from "./ports/read-models.js";
import type { ContentRepositories } from "./ports/repositories.js";
import type { PageRenderer, SourceRepository } from "./ports/source-repository.js";

/** The outbound adapters Content's use cases need, handed in by the composition root. */
export interface ContentAdapters {
  uow: UnitOfWork<{ content: ContentRepositories }>;
  clock: Clock;
  ids: IdGenerator;
  ai: ContentAI;
  media: MediaStore;
  sources: SourceRepository;
  renderer: PageRenderer;
  random: RandomSource;
  evalRuns: EvalRunReads;
  reads: ContentReadModels;
}

export type Deps = ContentAdapters;
export type Ctx = UnitOfWorkContext<{ content: ContentRepositories }>;

interface Saveable {
  pullEvents(): DomainEvent[];
}

/** Saves aggregates through their repository and publishes the events they recorded (same transaction). */
export async function commit<A extends Saveable>(ctx: Ctx, repo: { save(a: A): Promise<void> }, ...aggregates: A[]): Promise<void> {
  for (const a of aggregates) {
    await repo.save(a);
    await ctx.events.publish(a.pullEvents());
  }
}
