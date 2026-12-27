import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../..");

/** Runs a checker whose exit code says "found something" and returns its output. */
function output(command: string, args: string[]): string {
  try {
    return execFileSync("npx", [command, ...args], { cwd: ROOT, encoding: "utf8", stdio: "pipe", maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    return (e as { stdout: string }).stdout;
  }
}

/**
 * CI rejects deliberately forbidden imports across the contexts' boundaries (design review R19 and
 * the vertical slices): the fixtures import server and worker entries and internals from a stand-in
 * for another context; only the published entries pass.
 */
describe("the contexts' outer boundaries", () => {
  let violations: string[];
  beforeAll(() => {
    const out = output("depcruise", ["tools/boundary-check/fixtures", "--config", ".dependency-cruiser.cjs", "--output-type", "json"]);
    violations = (JSON.parse(out).summary.violations as { from: string; rule: { name: string } }[]).map((v) => `${v.from.split("/").pop()}:${v.rule.name}`);
  }, 60_000);

  it.each([
    "uses-server.ts:content-server-only-in-composition-roots",
    "uses-worker.ts:content-worker-only-in-apps-worker",
    "uses-internals.ts:only-public-content-outside-the-context",
    "uses-identity-server.ts:identity-server-only-in-composition-roots",
    "uses-identity-worker.ts:identity-worker-only-in-apps-worker",
    "uses-identity-internals.ts:only-public-identity-outside-the-context",
    "uses-better-auth.ts:better-auth-only-in-the-sign-in-provider",
    "uses-identity.ts:shared-depends-on-no-context",
    "uses-notifications.ts:no-context-imports-notifications",
    "uses-notifications.ts:shared-depends-on-no-context",
    "uses-notifications-server.ts:notifications-server-only-in-composition-roots",
    "uses-notifications-worker.ts:notifications-worker-only-in-apps-worker",
    "uses-notifications-internals.ts:only-public-notifications-outside-the-context",
    "uses-email-provider.ts:email-provider-only-in-the-email-sender",
    "uses-react.ts:no-react-in-core",
  ])("rejects %s", (violation) => expect(violations).toContain(violation));

  it("accepts the published entries", () => {
    expect(violations.filter((v) => v.startsWith("uses-public.ts") || v.startsWith("uses-identity-public.ts"))).toEqual([]);
  });

  it("rejects Math.random in Identity", () => {
    expect(output("eslint", ["tools/boundary-check/fixtures/identity-random.ts"])).toContain("Use the SecretGenerator port");
  }, 60_000);
});

describe("@slaag/core/identity", () => {
  it("pulls in no library, database or adapter", () => {
    const out = output("depcruise", ["packages/core/src/identity/index.ts", "--config", ".dependency-cruiser.cjs", "--output-type", "json"]);
    const reached = (JSON.parse(out).modules as { source: string }[]).map((m) => m.source);
    expect(reached.length).toBeGreaterThan(5);
    expect(reached.filter((s) => !/^packages\/core\/src\/(identity\/(index\.ts|public\/|domain\/)|shared\/kernel\/)/.test(s))).toEqual([]);
  }, 60_000);

  it("is a package export, and so are only its server, worker and testing entries", () => {
    const { exports } = JSON.parse(readFileSync(join(ROOT, "packages/core/package.json"), "utf8")) as { exports: Record<string, string> };
    expect(Object.keys(exports).filter((k) => k.startsWith("./identity"))).toEqual(["./identity", "./identity/server", "./identity/testing", "./identity/worker"]);
  });
});

describe("@slaag/core/notifications", () => {
  it("pulls in no library, database, template or adapter", () => {
    const out = output("depcruise", ["packages/core/src/notifications/index.ts", "--config", ".dependency-cruiser.cjs", "--output-type", "json"]);
    const reached = (JSON.parse(out).modules as { source: string }[]).map((m) => m.source);
    expect(reached.length).toBeGreaterThan(3);
    expect(reached.filter((s) => !/^packages\/core\/src\/(notifications\/(index\.ts|public\/|domain\/)|shared\/(kernel|ports)\/)/.test(s))).toEqual([]);
  }, 60_000);
});
