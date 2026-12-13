import { afterAll } from "vitest";

/**
 * PostgreSQL tests fail on pg's overlapping-query warning: work on one transaction must run its
 * queries in sequence (pg 9 refuses overlap). See `inSequence` in packages/core/src/shared/kernel.
 */
const overlapping: string[] = [];
process.on("warning", (w) => {
  if (w.message.includes("already executing a query")) overlapping.push(w.stack ?? w.message);
});
afterAll(() => {
  if (overlapping.length > 0) throw new Error(`pg: overlapping queries on one client (${overlapping.length}):\n${overlapping[0]}`);
});
