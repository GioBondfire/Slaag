import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

/**
 * CI rejects deliberately forbidden imports across Content's boundary (design review R19 and the
 * vertical slice): the fixtures import Content's server and worker entries and its internals from a
 * stand-in for another context; only the published entry passes.
 */
describe("Content's outer boundary", () => {
  it("rejects the server and worker entries and internals outside their callers", () => {
    let out = "";
    try {
      out = execFileSync("npx", ["depcruise", "tools/boundary-check/fixtures", "--config", ".dependency-cruiser.cjs", "--output-type", "json"], { encoding: "utf8", stdio: "pipe" });
    } catch (e) {
      out = (e as { stdout: string }).stdout;
    }
    const violations = (JSON.parse(out).summary.violations as { from: string; rule: { name: string } }[]).map((v) => `${v.from.split("/").pop()}:${v.rule.name}`);
    expect(violations).toContain("uses-server.ts:content-server-only-in-composition-roots");
    expect(violations).toContain("uses-worker.ts:content-worker-only-in-apps-worker");
    expect(violations).toContain("uses-internals.ts:only-public-content-outside-the-context");
    expect(violations.some((v) => v.startsWith("uses-public.ts"))).toBe(false);
  }, 60_000);
});
