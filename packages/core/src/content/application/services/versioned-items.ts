import { invariant } from "../../../shared/kernel/errors.js";
import type { VersionedAggregate } from "../../domain/review/versioned-aggregate.js";
import type { ItemKind } from "../../domain/review/versioned-item.js";
import { ReviewPolicies } from "../../domain/review/review-policies.js";
import { SpotCheck } from "../../domain/review/spot-check.js";
import type { QuestionType } from "../../public/catalogue-contract/question-types.js";
import { type Ctx, commit, type Deps } from "../deps.js";
import type { Repository } from "../ports/repositories.js";

// biome-ignore lint: any aggregate kind
type AnyVersioned = VersionedAggregate<any, any>;

/** The repository holding a versioned item kind (fact cores live on Fact, alternatives on Exhibit). */
export function repositoryFor(ctx: Ctx, kind: ItemKind): Repository<AnyVersioned> {
  const r = ctx.repos.content;
  const repos: Record<ItemKind, unknown> = {
    fact_core: r.facts,
    anchor: r.anchors,
    link_set: r.linkSets,
    question: r.questions,
    exhibit_alternative: r.exhibits,
  };
  return repos[kind] as Repository<AnyVersioned>;
}

export async function loadVersioned(ctx: Ctx, kind: ItemKind, id: string): Promise<{ item: AnyVersioned; repo: Repository<AnyVersioned> }> {
  const repo = repositoryFor(ctx, kind);
  return { item: await repo.load(id), repo };
}

/** Source document an item is reviewed under (spot-check tallies and reviewer mode). */
export async function sourceOf(ctx: Ctx, kind: ItemKind, item: AnyVersioned): Promise<string | null> {
  const r = ctx.repos.content;
  switch (kind) {
    case "anchor":
    case "exhibit_alternative":
    case "question":
      return (item as unknown as { sourceDocumentId: string }).sourceDocumentId;
    case "fact_core":
    case "link_set": {
      const anchors = await r.anchors.listByFact(item.id);
      return anchors[0]?.sourceDocumentId ?? null;
    }
  }
}

/** After an auto-approval, draws the item into the spot-check queue at its kind's rate. */
export async function maybeDrawSpotCheck(
  ctx: Ctx,
  deps: Deps,
  s: { itemKind: ItemKind; itemId: string; version: number; sourceDocumentId: string | null; questionType?: QuestionType },
): Promise<boolean> {
  if (!s.sourceDocumentId) return false;
  const rate = ReviewPolicies.spotCheckRate(s.itemKind, s.questionType);
  if (!ReviewPolicies.drawForSpotCheck(rate, deps.random)) return false;
  const check = SpotCheck.draw(deps.ids.next("spot"), {
    itemKind: s.itemKind,
    itemId: s.itemId,
    version: s.version,
    sourceDocumentId: s.sourceDocumentId,
    drawnAt: deps.clock.now(),
  });
  await commit(ctx, ctx.repos.content.spotChecks, check);
  return true;
}

export function assertInReview(item: AnyVersioned, version: number): void {
  const v = item.item.version(version);
  invariant(v.state === "in_review" || v.state === "draft", "error.review.version_not_open", { itemId: item.id, version, state: v.state });
}
