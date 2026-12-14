/**
 * The dependency rule (ARCHITECTURE.md › Layer Map; CONTENT-MODULE-STRUCTURE.md › Rules):
 * domain imports nothing outside domain (plus the catalogue contract and the shared kernel/ports);
 * application imports domain; adapters import application and domain. Only content/public (and the
 * the entry points content/index.ts, server.ts and worker.ts) is visible outside the context.
 */
const CONTENT = "^packages/core/src/content/";
module.exports = {
  forbidden: [
    {
      name: "domain-is-pure",
      severity: "error",
      comment: "Domain (ring 1) may import only domain, the catalogue contract, the shared kernel and ports, and zod.",
      from: { path: `${CONTENT}domain/` },
      to: {
        pathNot: [
          `${CONTENT}domain/`,
          `${CONTENT}public/catalogue-contract/`,
          "^packages/core/src/shared/kernel/",
          "^packages/core/src/shared/adapters/fakes/", // test files only (see test-only rule)
          `${CONTENT}test-support/`,
          "node_modules/zod",
          "node_modules/vitest",
          "node_modules/@vitest",
        ],
      },
    },
    {
      name: "catalogue-contract-is-pure",
      severity: "error",
      from: { path: `${CONTENT}public/catalogue-contract/` },
      to: { path: [`${CONTENT}(application|adapters)/`, "^packages/db/"] },
    },
    {
      name: "application-does-not-import-adapters",
      severity: "error",
      comment: "Application (ring 2) never imports an adapter or the database package.",
      from: { path: `${CONTENT}application/`, pathNot: "\\.test\\.ts$" },
      to: { path: [`${CONTENT}adapters/`, "^packages/db/", "node_modules/drizzle-orm", "node_modules/pg-boss"] },
    },
    {
      name: "shared-depends-on-no-context",
      severity: "error",
      from: { path: "^packages/core/src/shared/" },
      to: { path: CONTENT },
    },
    {
      name: "only-public-content-outside-the-context",
      severity: "error",
      comment: "Outside packages/core/src/content, import only the entry points (index.ts, server.ts, worker.ts) or content/public/.",
      from: { pathNot: [CONTENT] },
      to: {
        path: CONTENT,
        pathNot: [`${CONTENT}index\\.ts$`, `${CONTENT}public/`, `${CONTENT}(server|worker)\\.ts$`, `${CONTENT}adapters/outbound/fakes/index\\.ts$`],
      },
    },
    {
      name: "content-server-only-in-composition-roots",
      severity: "error",
      comment: "@slaag/core/content/server is for the apps' composition roots only (design review R19).",
      from: { pathNot: [CONTENT, "/composition\\.ts$", "\\.test\\.ts$"] },
      to: { path: `${CONTENT}server\\.ts$` },
    },
    {
      name: "content-worker-only-in-apps-worker",
      severity: "error",
      comment: "@slaag/core/content/worker is for apps/worker only (design review R19).",
      from: { pathNot: [CONTENT, "^apps/worker/", "\\.test\\.ts$"] },
      to: { path: `${CONTENT}worker\\.ts$` },
    },
    {
      name: "fakes-only-in-tests",
      severity: "error",
      comment: "Production code never imports test fakes or test support.",
      from: { pathNot: ["\\.test\\.ts$", "/fakes/", "/test-support/", "\\.contract\\.ts$"] },
      to: { path: ["/adapters/fakes/", "/outbound/fakes/", "/test-support/"] },
    },
    {
      name: "apps-use-mantine-only-through-ui",
      severity: "error",
      comment:
        "Product screens are built only from @slaag/ui, which wraps Mantine with the brand tokens (kitchen sink). " +
        "Add or extend a component in packages/ui instead. Applies to the web app and the back office (DESIGN-BRIEF.md, Back office 2026-12-14).",
      from: { path: "^apps/(web|backoffice)/" },
      to: { path: ["(^|/)node_modules/@mantine/", "^@mantine/"] },
    },
    {
      name: "no-circular",
      severity: "warn",
      // TanStack Router's generated route tree and router.tsx refer to each other by design.
      from: { pathNot: "(routeTree\\.gen|router)\\.tsx?$" },
      to: { circular: true, pathNot: "routeTree\\.gen\\.ts$" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    exclude: { path: ["node_modules", "\\.d\\.ts$", "dist", "\\.output"] },
    tsConfig: { fileName: "tsconfig.depcruise.json" },
  },
};
