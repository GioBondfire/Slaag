import { type Actor, requireCurator } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";
import type { SourceFilter } from "../ports/read-models.js";

/** Work queues: missing page numbers, unplaced pages, pages to re-photograph (AC-C4). Curator. */
export const workQueue =
  (deps: Deps) =>
  async (input: { actor: Actor; queue: "page_number" | "unplaced" | "rephoto"; filter: SourceFilter }) => {
    requireCurator(input.actor);
    const q = deps.reads.workQueues;
    if (input.queue === "page_number") return q.pageNumberQueue(input.filter);
    if (input.queue === "unplaced") return q.unplacedQueue(input.filter);
    return q.rephotoQueue(input.filter);
  };
