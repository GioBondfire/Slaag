import { DrizzleUnitOfWork } from "../../shared/adapters/drizzle/drizzle-unit-of-work.js";
import type { Db } from "../../shared/adapters/drizzle/types.js";
import { systemClock } from "../../shared/adapters/system-clock.js";
import { randomIds } from "../../shared/kernel/ids.js";
import { mathRandom } from "../../shared/ports/random.js";
import type { ContentAdapters } from "../application/deps.js";
import type { MediaStore } from "../application/ports/media-store.js";
import type { PageRenderer, SourceRepository } from "../application/ports/source-repository.js";
import type { AiRoute } from "../domain/ai-work/provenance.js";
import type { AiTaskKind } from "../domain/ai-work/ai-routing-table.js";
import type { Pricing } from "./outbound/content-ai/pricing.js";
import type { ProviderAdapter } from "./outbound/content-ai/provider-adapter.js";
import { RoutingContentAI, routingTableRouteSource } from "./outbound/content-ai/routing-content-ai.js";
import { drizzleReadModels } from "./outbound/drizzle-queries/read-models.js";
import { contentRepositories } from "./outbound/drizzle-repositories/index.js";
import { unconfiguredMediaStore, unconfiguredPageRenderer, unconfiguredSourceRepository } from "./outbound/unconfigured.js";
import { contentEventOrderKey } from "../domain/events.js";

/**
 * All of Content's real outbound adapters (PostgreSQL, AI providers, clock, IDs, files), for the
 * apps' composition roots (backoffice and worker build the same set; each still owns its
 * composition.ts). File adapters not built yet default to `unconfigured*`.
 */
export function createContentAdapters(options: {
  db: Db;
  providers: readonly ProviderAdapter[];
  pricing: Pricing;
  /** Routes used until the routing table has one for a task kind. */
  fallbackRoutes?: Partial<Record<AiTaskKind, AiRoute>>;
  media?: MediaStore;
  sources?: SourceRepository;
  renderer?: PageRenderer;
}): ContentAdapters {
  const uow = new DrizzleUnitOfWork(options.db, (tx) => ({ content: contentRepositories(tx) }), "content", contentEventOrderKey);
  return {
    uow,
    clock: systemClock,
    ids: randomIds,
    ai: new RoutingContentAI(routingTableRouteSource(uow), options.providers, options.pricing, mathRandom, options.fallbackRoutes ?? {}),
    media: options.media ?? unconfiguredMediaStore,
    sources: options.sources ?? unconfiguredSourceRepository,
    renderer: options.renderer ?? unconfiguredPageRenderer,
    random: mathRandom,
    reads: drizzleReadModels(options.db),
  };
}
