import type { ActorRef } from "../../../shared/kernel/actor.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { Fact } from "../../domain/facts/fact.js";
import { type FactLink, FactLinkSet } from "../../domain/facts/fact-link-set.js";
import { SourceAnchor } from "../../domain/facts/source-anchor.js";
import type { AiTask } from "../../domain/ai-work/ai-task.js";
import type { FactCandidate } from "../../domain/ingestion/fact-candidate.js";
import { type Ctx, commit, type Deps } from "../deps.js";
import { recalculate } from "./catalogue-recalculation.js";
import { submitForReview } from "./review-submission.js";

type Approval = "curator" | "ai_review";

/** Links from a candidate, resolved to FactIds; links to candidates not yet approved are skipped. */
async function resolveLinks(ctx: Ctx, candidate: FactCandidate, ownFactId: string): Promise<FactLink[]> {
  const links: FactLink[] = [];
  for (const l of candidate.links) {
    let target: string | undefined;
    if (l.target.kind === "fact") target = l.target.id;
    else target = (await ctx.repos.content.factCandidates.find(l.target.id))?.resolution?.factId;
    if (target && target !== ownFactId && !links.some((x) => x.type === l.type && x.targetFactId === target)) {
      links.push({ type: l.type, targetFactId: target, ...(l.position !== undefined ? { position: l.position } : {}) });
    }
  }
  return links;
}

/**
 * Sibling candidates already approved whose proposed links point at this candidate get the link
 * now that it has a FactId (derived version of their link set).
 */
async function completeSiblingLinks(ctx: Ctx, deps: Deps, candidate: FactCandidate, factId: string, by: ActorRef, at: Date): Promise<void> {
  const siblings = await ctx.repos.content.factCandidates.listByPageVersion(candidate.pageVersionId);
  for (const s of siblings) {
    const siblingFactId = s.resolution?.factId;
    if (!siblingFactId || s.id === candidate.id) continue;
    const toMe = s.links.filter((l) => l.target.kind === "candidate" && l.target.id === candidate.id);
    if (toMe.length === 0) continue;
    const set = await ctx.repos.content.linkSets.find(siblingFactId);
    if (!set) continue;
    const current = set.item.openDraft?.content ?? set.liveLinks;
    const added = toMe
      .filter((l) => !current.some((c) => c.type === l.type && c.targetFactId === factId))
      .map((l) => ({ type: l.type, targetFactId: factId, ...(l.position !== undefined ? { position: l.position } : {}) }));
    if (added.length === 0) continue;
    set.repointDerived([...current, ...added], by, at);
    await commit(ctx, ctx.repos.content.linkSets, set);
    await recalculate(ctx, deps, "link_set", siblingFactId);
  }
}

async function markSourceHasContent(ctx: Ctx, sourceDocumentId: string): Promise<void> {
  const source = await ctx.repos.content.sourceDocuments.load(sourceDocumentId);
  source.markHasContent();
  await commit(ctx, ctx.repos.content.sourceDocuments, source);
}

async function markPageResolvedIfDone(ctx: Ctx, pageVersionId: string): Promise<void> {
  const candidates = await ctx.repos.content.factCandidates.listByPageVersion(pageVersionId);
  if (candidates.every((c) => c.isResolved)) {
    const pv = await ctx.repos.content.pageVersions.find(pageVersionId);
    if (pv) {
      pv.markResolved();
      await commit(ctx, ctx.repos.content.pageVersions, pv);
    }
  }
}

/** Gate 1: creates the Fact, its first SourceAnchor and its FactLinkSet, all approved; the live catalogue changes in the same transaction (R4). */
export async function approveCandidateAsNewFact(ctx: Ctx, deps: Deps, candidate: FactCandidate, by: ActorRef, approval: Approval) {
  const at = deps.clock.now();
  const r = ctx.repos.content;
  const factId = deps.ids.next("fact");
  const anchorId = deps.ids.next("anchor");
  const fact = Fact.fromCandidate(factId, candidate.core, { language: candidate.language, subject: candidate.subject }, by, at, approval);
  const anchor = SourceAnchor.createApproved(anchorId, factId, candidate.anchor, by, at, approval);
  const links = FactLinkSet.createApproved(factId, await resolveLinks(ctx, candidate, factId), by, at, approval);
  candidate.resolve("approved_as_new_fact", by, at, { factId, anchorId });
  await commit(ctx, r.facts, fact);
  await commit(ctx, r.anchors, anchor);
  await commit(ctx, r.linkSets, links);
  await commit(ctx, r.factCandidates, candidate);
  await completeSiblingLinks(ctx, deps, candidate, factId, by, at);
  await markSourceHasContent(ctx, candidate.sourceDocumentId);
  await markPageResolvedIfDone(ctx, candidate.pageVersionId);
  // R4: the live catalogue changes in the same transaction as the approval.
  await recalculate(ctx, deps, "fact", factId);
  return { factId, anchorId };
}

/**
 * Accepts the proposed match: re-anchors the existing anchor (keeping AnchorId and FactId) or adds
 * an anchor to the existing fact. Accepting is the light "confirm match" review. A proposed core
 * change becomes a fact-core draft for full Gate 1.
 */
export async function acceptCandidateMatch(ctx: Ctx, deps: Deps, candidate: FactCandidate, by: ActorRef, approval: Approval, queueTask: (t: AiTask) => void) {
  const at = deps.clock.now();
  const r = ctx.repos.content;
  const proposal = candidate.proposal;
  invariant(proposal && proposal.kind !== "new_fact", "error.candidate.no_match_proposed", { candidateId: candidate.id });
  const fact = await r.facts.load(proposal.factId);
  invariant(fact.item.isAvailable || fact.item.liveVersion, "error.candidate.match_target_not_live", { factId: fact.id });
  // R22: one language per fact; an anchor in another language is never added to it.
  invariant(fact.language === candidate.language, "error.candidate.match_language_differs", { factId: fact.id, language: candidate.language });
  let anchorId: string;
  if (proposal.kind === "reanchor") {
    const anchor = await r.anchors.load(proposal.anchorId);
    invariant(anchor.factId === fact.id, "error.candidate.anchor_fact_mismatch");
    const n = anchor.reanchor({ ...candidate.anchor, sourceDocumentId: anchor.sourceDocumentId }, by, at);
    anchor.approve(n, by, at, { approval });
    await commit(ctx, r.anchors, anchor);
    anchorId = anchor.id;
  } else {
    anchorId = deps.ids.next("anchor");
    await commit(ctx, r.anchors, SourceAnchor.createApproved(anchorId, fact.id, candidate.anchor, by, at, approval));
  }
  if (proposal.coreChange) {
    const n = fact.propose(proposal.coreChange, by, at);
    await submitForReview(ctx, deps, fact, n, { itemKind: "fact_core", sourceDocumentId: candidate.sourceDocumentId, subject: fact.subject }, by, {
      reviewKind: "fact_core",
      pageImageRef: null,
      facts: [],
    }, queueTask);
    await commit(ctx, r.facts, fact);
  }
  candidate.resolve("match_accepted", by, at, { factId: fact.id, anchorId });
  await commit(ctx, r.factCandidates, candidate);
  await markSourceHasContent(ctx, candidate.sourceDocumentId);
  await markPageResolvedIfDone(ctx, candidate.pageVersionId);
  await recalculate(ctx, deps, "anchor", anchorId);
  return { factId: fact.id, anchorId };
}

export async function rejectCandidate(ctx: Ctx, deps: Deps, candidate: FactCandidate, by: ActorRef, reason: string) {
  candidate.resolve("rejected", by, deps.clock.now(), { reason });
  await commit(ctx, ctx.repos.content.factCandidates, candidate);
  await markPageResolvedIfDone(ctx, candidate.pageVersionId);
}

export { markPageResolvedIfDone };
