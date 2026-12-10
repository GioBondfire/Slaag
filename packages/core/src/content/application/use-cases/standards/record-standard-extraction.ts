import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import { StandardNodeCandidate } from "../../../domain/standards/standard-node-candidate.js";
import { commit, type Deps } from "../../deps.js";
import type { TaskOutput } from "../../ports/content-ai.js";

/**
 * Creates standard node candidates (tree and node content, down to content items where listed);
 * for a later language, carries the AI's proposed matches to existing nodes. Job (AI result).
 */
export const recordStandardExtraction =
  (deps: Deps) =>
  async (input: { actor: Actor; aiTaskId: string }): Promise<{ candidateIds: string[] }> => {
    requireSystemOrCurator(input.actor);
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const task = await r.aiTasks.load(input.aiTaskId);
      if (task.status !== "done") {
        if (task.status === "failed") {
          task.markRecorded();
          await commit(ctx, r.aiTasks, task);
        }
        return { candidateIds: [] };
      }
      const out = task.output as TaskOutput<"standard_extraction">;
      const sourceDocumentId = task.subject.sourceDocumentId as string;
      const doc = await r.sourceDocuments.load(sourceDocumentId);
      const ids = new Map(out.nodes.map((n) => [n.key, deps.ids.next("stdcand")]));
      const candidateIds: string[] = [];
      for (const [i, n] of out.nodes.entries()) {
        const c = StandardNodeCandidate.propose(ids.get(n.key) as string, {
          standardId: task.subject.standardId as string,
          sourceDocumentId,
          language: doc.language,
          level: n.level,
          parentCandidateId: n.parentKey ? (ids.get(n.parentKey) ?? null) : null,
          order: i,
          text: { title: n.title, description: n.description, contentItems: n.contentItems },
          proposedMatchNodeId: n.matchNodeId,
        });
        await commit(ctx, r.standardNodeCandidates, c);
        candidateIds.push(c.id);
      }
      task.markRecorded();
      await commit(ctx, r.aiTasks, task);
      return { candidateIds };
    });
  };
