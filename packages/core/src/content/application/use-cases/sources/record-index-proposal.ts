import { type Actor, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import type { IndexNode } from "../../../domain/sources/index-tree.js";
import { IndexTree } from "../../../domain/sources/index-tree.js";
import { commit, type Deps } from "../../deps.js";
import type { TaskOutput } from "../../ports/content-ai.js";

export interface RecordIndexProposalInput {
  actor: Actor;
  aiTaskId: string;
}

/** Stores the AI-proposed index tree and standard mapping (job, AI result). */
export const recordIndexProposal =
  (deps: Deps) =>
  async (input: RecordIndexProposalInput): Promise<void> => {
    requireSystemOrCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const task = await r.aiTasks.load(input.aiTaskId);
      if (task.status === "recorded" || task.status === "ignored") return;
      const sourceDocumentId = task.subject.sourceDocumentId as string;
      if (task.status === "done" && task.route) {
        const out = task.output as TaskOutput<"index_proposal">;
        const ids = new Map(out.nodes.map((n) => [n.key, deps.ids.next("node")]));
        const nodes: IndexNode[] = out.nodes.map((n, i) => ({
          id: ids.get(n.key) as string,
          parentId: n.parentKey ? (ids.get(n.parentKey) ?? null) : null,
          level: n.level,
          title: n.title,
          pageRange: n.pageFrom !== null && n.pageTo !== null ? { from: n.pageFrom, to: n.pageTo } : null,
          order: i,
          standardRefs: n.standardRefs,
        }));
        const tree = (await r.indexTrees.find(sourceDocumentId)) ?? IndexTree.empty(sourceDocumentId);
        tree.recordProposal(
          nodes,
          { taskKind: task.kind, route: task.route, routeRole: "champion", costMicroUsd: task.costMicroUsd, at: deps.clock.now(), attempt: task.attempt },
          deps.clock.now(),
        );
        await commit(ctx, r.indexTrees, tree);
      }
      task.markRecorded();
      await commit(ctx, r.aiTasks, task);
    });
  };
