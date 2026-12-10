import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { contentEvent } from "../../../domain/events.js";
import { StandardNode, type StandardNodeText } from "../../../domain/standards/standard-node.js";
import { commit, type Deps } from "../../deps.js";

export interface StandardCandidateDecision {
  candidateId: string;
  /** create: a new node; match: add this language's text to an existing node; reject: drop. */
  action: "create" | "match" | "reject";
  matchNodeId?: string;
  correctedText?: StandardNodeText;
}

/**
 * Confirms or corrects the extracted tree and matches against the document; adds that language's
 * text; emits StandardTreeConfirmed. Every candidate of the document must be decided. Curator.
 */
export const confirmStandardTree =
  (deps: Deps) =>
  async (input: { actor: Actor; sourceDocumentId: string; decisions: StandardCandidateDecision[] }): Promise<{ nodeIds: string[] }> => {
    requireCurator(input.actor);
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const doc = await r.sourceDocuments.load(input.sourceDocumentId);
      invariant(doc.type === "standard_document" && doc.standardId, "error.standard.not_a_standard_document");
      const candidates = (await r.standardNodeCandidates.listBySourceDocument(doc.id)).filter((c) => c.status === "proposed");
      const decisions = new Map(input.decisions.map((d) => [d.candidateId, d]));
      invariant(candidates.every((c) => decisions.has(c.id)), "error.standard.undecided_candidates");
      const nodeIds: string[] = [];
      // Parents before children.
      for (const c of [...candidates].sort((a, b) => a.level - b.level || a.order - b.order)) {
        const d = decisions.get(c.id);
        if (!d || d.action === "reject") {
          c.reject();
          await commit(ctx, r.standardNodeCandidates, c);
          continue;
        }
        const text = d.correctedText ?? c.text;
        let node: StandardNode;
        if (d.action === "match") {
          invariant(d.matchNodeId ?? c.proposedMatchNodeId, "error.standard.match_needs_node", { candidateId: c.id });
          node = await r.standardNodes.load((d.matchNodeId ?? c.proposedMatchNodeId) as string);
          invariant(node.standardId === doc.standardId, "error.standard.match_other_standard");
          node.setText(c.language, text);
        } else {
          const parent = c.parentCandidateId ? await r.standardNodeCandidates.load(c.parentCandidateId) : undefined;
          invariant(!parent || parent.resultingNodeId, "error.standard.parent_rejected", { candidateId: c.id });
          node = StandardNode.create(
            deps.ids.next("stdnode"),
            { standardId: doc.standardId, level: c.level, parentId: parent?.resultingNodeId ?? null, order: c.order },
            c.language,
            text,
          );
        }
        await commit(ctx, r.standardNodes, node);
        c.confirm(node.id, d.correctedText);
        await commit(ctx, r.standardNodeCandidates, c);
        nodeIds.push(node.id);
      }
      await ctx.events.publish([
        contentEvent("StandardTreeConfirmed", deps.clock.now(), { standardId: doc.standardId, sourceDocumentId: doc.id, language: doc.language }),
      ]);
      return { nodeIds };
    });
  };
