/**
 * The dependency rule (ARCHITECTURE.md › Layer Map; CONTENT-MODULE-STRUCTURE.md › Rules):
 * domain imports nothing outside domain (plus the catalogue contract and the shared kernel/ports);
 * application imports domain; adapters import application and domain. Only a context's public/ (and
 * its entry points index.ts, server.ts and worker.ts) is visible outside it. The same for Identity
 * (IDENTITY-MODULE-STRUCTURE.md › Enforcing the boundaries in CI) and for Notifications
 * (NOTIFICATIONS-MODULE-STRUCTURE.md).
 */
const CONTENT = "^packages/core/src/content/";
const IDENTITY = "^packages/core/src/identity/";
const NOTIFICATIONS = "^packages/core/src/notifications/";
const TESTS = ["\\.test\\.ts$", "/test-support/", "\\.contract\\.ts$"];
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
      from: { path: ["^packages/core/src/shared/", "^packages/core/src/usage-limits/", "/fixtures/shared/"] },
      to: { path: [CONTENT, IDENTITY, NOTIFICATIONS] },
    },
    {
      name: "identity-domain-is-pure",
      severity: "error",
      comment: "Identity's domain imports only itself and the shared kernel.",
      from: { path: `${IDENTITY}domain/`, pathNot: TESTS },
      to: { pathNot: [`${IDENTITY}domain/`, "^packages/core/src/shared/kernel/"] },
    },
    {
      name: "identity-application-does-not-import-adapters",
      severity: "error",
      from: { path: `${IDENTITY}(application|public)/`, pathNot: TESTS },
      to: { path: [`${IDENTITY}adapters/`, "^packages/db/", "/adapters/", "/drizzle-", "node_modules/(drizzle-orm|better-auth|jose|pg|pg-boss)/"] },
    },
    {
      name: "only-public-identity-outside-the-context",
      severity: "error",
      comment: "Outside packages/core/src/identity, import only @slaag/core/identity (and, where allowed, /server, /worker, /testing). One test follows a sign-in email through both contexts and uses Identity's PostgreSQL harness.",
      from: { pathNot: [IDENTITY, `${NOTIFICATIONS}test-support/sign-in-emails\\.db\\.test\\.ts$`] },
      to: { path: IDENTITY, pathNot: [`${IDENTITY}(index|server|worker)\\.ts$`, `${IDENTITY}adapters/outbound/fakes/index\\.ts$`] },
    },
    {
      name: "identity-server-only-in-composition-roots",
      severity: "error",
      comment: "@slaag/core/identity/server is for the apps' composition roots only; its types may be named elsewhere in an app.",
      from: { pathNot: [IDENTITY, "^apps/(web|backoffice)/src/server/composition\\.ts$", "^apps/worker/src/composition\\.ts$", "\\.test\\.ts$"] },
      to: { path: `${IDENTITY}server\\.ts$`, dependencyTypesNot: ["type-only"] },
    },
    {
      name: "identity-worker-only-in-apps-worker",
      severity: "error",
      from: { pathNot: [IDENTITY, "^apps/worker/", "\\.test\\.ts$"] },
      to: { path: `${IDENTITY}worker\\.ts$` },
    },
    {
      name: "better-auth-only-in-the-sign-in-provider",
      severity: "error",
      comment: "One folder knows which sign-in library Slaag uses.",
      from: { pathNot: `${IDENTITY}adapters/outbound/sign-in-provider/` },
      to: { path: ["(^|/)node_modules/@?better-auth/", "^@?better-auth(/|$)"] },
    },
    {
      name: "notifications-domain-is-pure",
      severity: "error",
      comment: "Notifications' domain imports only itself and the shared kernel.",
      from: { path: `${NOTIFICATIONS}domain/`, pathNot: TESTS },
      to: { pathNot: [`${NOTIFICATIONS}domain/`, "^packages/core/src/shared/kernel/"] },
    },
    {
      name: "notifications-application-does-not-import-adapters",
      severity: "error",
      from: { path: `${NOTIFICATIONS}(application|public)/`, pathNot: TESTS },
      to: { path: ["/adapters/", "^packages/(db|notification-templates)/", "(^|/)node_modules/(@aws-sdk/|drizzle-orm/|jose/|pg/|pg-boss/)", "^(@aws-sdk/|drizzle-orm|jose|pg|pg-boss)"] },
    },
    {
      name: "only-public-notifications-outside-the-context",
      severity: "error",
      comment: "Outside packages/core/src/notifications, import only @slaag/core/notifications (and, where allowed, /server, /worker, /testing).",
      from: { pathNot: [NOTIFICATIONS] },
      to: { path: NOTIFICATIONS, pathNot: [`${NOTIFICATIONS}(index|server|worker)\\.ts$`, `${NOTIFICATIONS}adapters/outbound/fakes/index\\.ts$`] },
    },
    {
      name: "no-context-imports-notifications",
      severity: "error",
      comment: "The other contexts publish events; they never call Notifications.",
      from: { path: ["^packages/core/src/", "/fixtures/(prep|shared)/"], pathNot: [NOTIFICATIONS] },
      to: { path: NOTIFICATIONS },
    },
    {
      name: "notifications-server-only-in-composition-roots",
      severity: "error",
      from: { pathNot: [NOTIFICATIONS, "^apps/(web|backoffice)/src/server/composition\\.ts$", "^apps/worker/src/composition\\.ts$", "\\.test\\.ts$"] },
      to: { path: `${NOTIFICATIONS}server\\.ts$`, dependencyTypesNot: ["type-only"] },
    },
    {
      name: "notifications-worker-only-in-apps-worker",
      severity: "error",
      from: { pathNot: [NOTIFICATIONS, "^apps/worker/", "\\.test\\.ts$"] },
      to: { path: `${NOTIFICATIONS}worker\\.ts$` },
    },
    {
      name: "email-provider-only-in-the-email-sender",
      severity: "error",
      comment: "One folder knows which service sends Slaag's email.",
      from: { pathNot: `${NOTIFICATIONS}adapters/outbound/(email-sender/|provider-adapters\\.test\\.ts$)` },
      to: { path: ["(^|/)node_modules/@aws-sdk/client-(ses|sns)", "^@aws-sdk/client-(ses|sns)"] },
    },
    {
      name: "no-react-in-core",
      severity: "error",
      comment: "Emails are drawn in packages/notification-templates.",
      from: { path: ["^packages/core/", "/fixtures/prep/"] },
      to: { path: ["(^|/)node_modules/(react|react-dom|@react-email)/", "^(react|react-dom|@react-email)(/|$)"] },
    },
    {
      name: "templates-know-no-context",
      severity: "error",
      from: { path: "^packages/notification-templates/" },
      to: { path: ["^packages/(core|db)/"] },
    },
    {
      name: "no-fakes-in-production",
      severity: "error",
      comment: "Fakes are for tests; packages/core's ./testing entries are the fakes themselves.",
      from: { path: "^(packages|apps)/", pathNot: [...TESTS, "/fakes/"] },
      to: { path: "/fakes/" },
    },
    {
      name: "identity-uses-no-weak-random",
      severity: "error",
      comment: "Codes, tokens and challenges come from node:crypto (I14).",
      from: { path: IDENTITY },
      to: { path: "^packages/core/src/shared/(kernel|ports)/random\\.ts$" },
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
    // node_modules is not excluded, only not followed: rules about libraries need to see the import.
    exclude: { path: ["^(packages|apps)/[^/]+/(dist|\\.output)/", "^(packages|apps|tools)/(?!.*node_modules).*\\.d\\.ts$"] },
    tsConfig: { fileName: "tsconfig.depcruise.json" },
  },
};
