import type { IdGenerator } from "../../../../shared/kernel/ids.js";
import type { IndexLevel, IndexNode } from "../../../domain/sources/index-tree.js";

/** A node as the back office sends it; `key`/`parentKey` link new nodes before they have IDs. */
export interface IndexNodeInput {
  id?: string;
  key: string;
  parentKey: string | null;
  level: IndexLevel;
  title: string;
  pageFrom: number | null;
  pageTo: number | null;
  standardRefs?: { standardId: string; nodeId: string }[];
}

export function toIndexNodes(nodes: IndexNodeInput[], ids: IdGenerator): IndexNode[] {
  const idByKey = new Map(nodes.map((n) => [n.key, n.id ?? ids.next("node")]));
  return nodes.map((n, i) => ({
    id: idByKey.get(n.key) as string,
    parentId: n.parentKey ? (idByKey.get(n.parentKey) ?? null) : null,
    level: n.level,
    title: n.title,
    pageRange: n.pageFrom !== null && n.pageTo !== null ? { from: n.pageFrom, to: n.pageTo } : null,
    order: i,
    standardRefs: n.standardRefs ?? [],
  }));
}
