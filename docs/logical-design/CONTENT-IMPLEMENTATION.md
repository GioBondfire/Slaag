# Content: first-pass implementation notes

This file goes with the first-pass implementation of the Content bounded context. It records what is built, what is stubbed and what is left, the assumptions made where the design docs are silent or disagree, and how to run the checks. Each assumption gives its reason and **what to review**.

Sources of truth: [CONTENT-MODULE-STRUCTURE.md](CONTENT-MODULE-STRUCTURE.md), [CONTENT-CONTEXT.md](CONTENT-CONTEXT.md), [ARCHITECTURE.md](ARCHITECTURE.md), [../TECH-STACK.md](../TECH-STACK.md), [TESTING.md](TESTING.md), and the AC-C criteria in [../PRD.md](../PRD.md).

## How to run

```bash
pnpm install
```

```bash
pnpm check
```

`pnpm check` runs typecheck in every package, the dependency rules (dependency-cruiser) and the in-memory tests.

The PostgreSQL tests need a database migrated with `packages/db/migrations`:

```bash
DATABASE_URL=postgres://… pnpm --filter @slaag/db migrate
```

```bash
DATABASE_URL=postgres://… pnpm test:db
```

`pnpm test:db` **empties every `content.*` table and `system.outbox`**. Point it only at a throwaway database.

Run the worker:

```bash
DATABASE_URL=postgres://… pnpm --filter @slaag/worker start
```

Run the back office:

```bash
DATABASE_URL=postgres://… STAFF_AUTH_DEV=1 pnpm --filter @slaag/backoffice dev
```

The development sign-in uses the headers `x-dev-staff-user` and `x-dev-staff-roles`; see Apps below.

Toolchain: Node 22, pnpm 10, TypeScript 6.0 (dependency-cruiser does not support TS 7 yet), Vitest 5, Zod 4, Drizzle ORM 0.45 and drizzle-kit 0.31, pg-boss 12, TanStack Start 1.170, Mantine 9, Vite 8.

## Status at a glance

| Area | State |
|---|---|
| Monorepo foundation (`packages/core`, `packages/db`, `packages/contracts`, `apps/backoffice`, `apps/worker`) | Done |
| `shared/`: kernel (errors, ids, actor, money, aggregate), ports (UnitOfWork, EventPublisher, JobQueue, Clock, Random), Drizzle unit of work, outbox publisher and relay, pg-boss job queue, fakes | Done |
| Content domain: sources, standards, ingestion, facts, questions, review, catalogue, events | Done |
| Content application: ports, application services, use cases (~60), queries, `createContentApplication` | Done (gaps listed under Left) |
| Inbound adapters: event handlers, jobs | Done |
| Outbound: in-memory fakes of every port | Done |
| Outbound: Drizzle repositories for all 25 aggregates, plus the catalogue projection | Done; round-trip tested on PostgreSQL 16 |
| Outbound: Drizzle read models | Partly: see Left |
| Outbound: ContentAI routing adapter, pricing, task schemas (11 kinds), prompts | Done (prompts are drafts) |
| Outbound: Anthropic provider adapter | **Stub**: prompt loading and JSON extraction are real; `submit` throws |
| Outbound: Drive source repository, R2 media store, page renderer | **Stub** (`unconfigured*`, every call throws `NotConfigured`) |
| `public/`: ContentCatalogue, catalogue contract, published events | Done |
| `packages/db`: `content` and `system` schemas, migrations 0000 (generated) and 0001 (context role) | Done; applied to PostgreSQL 16 |
| `packages/contracts`: Zod inputs for every staff server function | Done |
| `apps/worker`: composition, Content jobs, outbox relay loop | Done; smoke-started against PostgreSQL |
| `apps/backoffice`: composition, staff-auth middleware, ~55 server functions, two minimal routes | Done (UI minimal; real staff sign-in left) |

Tests: 95 in memory (domain, use-case rules, flows, the ContentAI contract against the fake and the routing adapter, the Anthropic helpers, the unit of work, staff auth), plus 3 on PostgreSQL (a repository round trip of every aggregate, and the main flow from upload to live catalogue run entirely on Drizzle repositories, read models and the outbox relay).

## Done: where things are

- **Domain** (`packages/core/src/content/domain/`): aggregates with `storedRevision`, `snapshot()`, `markSaved()` and `raise()`/`pullEvents()`. `VersionedItem` holds versions, holds, retirement and the transition log for fact cores, anchors, link sets, questions and exhibit alternatives.
- **Application** (`application/`): every use case is `(deps) => async (input: { actor, … })`. It authorises first, then writes inside `deps.uow.run` (or `withAiDispatch` when it queues AI tasks). `commit(ctx, repo, …aggregates)` saves each aggregate and publishes its events in the same transaction. The services in `application/services/` hold logic shared by several use cases (AI dispatch, pipeline steps, review routing, placement, catalogue recalculation…).
- **Pipeline progression** runs on events: each step's success raises an event, and the handlers in `adapters/inbound/event-handlers/` start the next step (for example `PageVersionRendered` leads to reading).
- **AI tasks** are queued inside the transaction, handed to ContentAI after commit, and collected by the `collect-ai-results` job. Each result is stored, acknowledged, then recorded by the recorder for its task kind.
- **Drizzle repositories** (`adapters/outbound/drizzle-repositories/`): `rootRepository` covers a root row with optimistic revision checks, plus child tables. `versioned-support.ts` maps `Version<T>`, holds and transitions. `contentRepositories(tx)` binds all of them to one transaction.
- **Composition**: `postgresContentAdapters({ db, providers, pricing })` builds Content's outbound adapters on PostgreSQL. Both apps' `composition.ts` call it.

## Stubbed

| What | Where | Behaviour now | To make it real |
|---|---|---|---|
| Anthropic provider | `content-ai/anthropic/anthropic-content-ai.ts` | `submit` loads the prompt (so a missing prompt version fails early), then throws. `loadPrompt`, `promptPath` and the JSON extraction in `translate.ts` are real and tested | Message Batches API call per task, `collect` from batch results, and the usage figures for Pricing |
| Prompts | `content-ai/anthropic/prompts/*.v1.md` | Drafts for all 11 task kinds | Curator and eval review (TESTING.md › Content AI evaluation) |
| Prices | apps' `composition.ts` | `new Pricing({}, DEFAULT_TYPICAL_USAGE)`: no prices, so every task costs 0 and estimates are 0 | Fill the price table (config) |
| Source repository (Drive), media store (R2), page renderer | `adapters/outbound/unconfigured.ts` | Throws `NotConfigured`. Uploads can be registered, but rendering fails, so the pipeline stops at render until these exist | Drive API adapter, R2 adapter (signed URLs per audience), PDF/image renderer with spread splitting |
| Staff sign-in | `apps/backoffice/src/server/middleware/staff-auth.ts` | Development only: `STAFF_AUTH_DEV=1` plus `x-dev-staff-user`/`x-dev-staff-roles` headers; otherwise every staff call is refused | Better Auth with staff Google sign-in, allow-list and roles (Identity & Access context) |
| Read models | `drizzle-queries/read-models.ts` | Coverage, spot-check error rates, run log, traceability, exhibits needing alternatives and provider comparison throw `ReadModelNotImplemented`. All of these work in memory | SQL for each (see Left) |

## Left (not built)

- **Use cases and jobs**
  - The `standard_node_match` recorder (later-language standard extraction matching).
  - `RetireReplacedQuestions` for the "regenerate" generation mode.
  - The `draw-spot-check-sample` job: spot checks are drawn inline when an item is auto-approved.
  - `AddToEvalSet`.
  - The eval-run store and tooling (`evals/content`). Only the `eval_runs` table and its read port exist.
  - Provider-comparison agreement and eval scores.
- **Generation**: group and paragraph questions over several facts (units are single facts only; see Generation below).
- **Retries**: back-off delays for automatic retries (they resubmit immediately).
- **SQL read models**: coverage, spot-check error rates, generation run log, traceability, exhibits needing alternatives, provider comparison.
- **Outbox fan-out through pg-boss**: the relay runs handlers in-process in the worker.
- **The database role in use**: migration 0001 creates `slaag_content` with grants on `content`, but the apps still connect as the `DATABASE_URL` user.
- **Concurrency tests** for the no-race invariants (TESTING.md).
- **Real contract runs** of ContentAI against a provider sandbox: the suite exists, but runs only against the fake and the routing adapter.
- **Back-office UI**: two screens (pipeline status; review queue with Gate 1 buttons). Every other screen still needs building on the server functions that exist.
- **Repository write efficiency**: child rows are deleted and reinserted on every save. That is correct but wasteful for items with long version histories.
- **`apps/web`**, Prep, `usage-limits` and the other contexts.

## Assumptions, by area

Each entry gives the assumption, the reason, and **Review:** what to check.

### Architecture and layering

1. **`application/services/` is an added folder** beside use cases and queries. It holds logic shared by several use cases (AI dispatch, pipeline steps, review routing, placement, catalogue recalculation, versioned-item helpers). *Reason:* the module structure has no place for shared application logic, and copying it into each use case would drift. **Review:** keep the folder, or fold each service into a named use case.
2. **The catalogue contract lives in `public/catalogue-contract/` but is treated as pure.** The domain and adapters import it, and it imports nothing outside the domain. *Reason:* the docs place it in `public/`, while also requiring the domain to use `effectiveImportance` and `LiveQuestion`. **Review:** whether it should move to `domain/catalogue/` and be re-exported from `public/`.
3. **`IdGenerator` port instead of `repository.nextId()`.** *Reason:* IDs are needed before any repository is touched (events, crops), and a fixed sequence keeps tests deterministic. **Review:** naming only.
4. **A `PageRenderer` port was added** (beside `SourceRepository`). *Reason:* rendering is a separate concern from fetching files, and has its own fake. **Review:** whether it belongs inside the source repository port.
5. **`acknowledge()` on ContentAI.** Collected results are acknowledged only after they are stored, so a crash between collecting and storing loses nothing. **Review:** that this matches the provider batch semantics you expect.
6. **AI tasks are queued in the transaction and dispatched after commit**, with a sweep in `collectAiResults` for queued tasks a crash left behind. Task IDs are deterministic (`kind:subjectKey:attempt`; shadows add `#shadow`), so recording is idempotent. **Review:** the at-least-once story in ARCHITECTURE.md.
7. **Pipeline progression goes through outbox events.** The new event `PageVersionRendered` and the `AdvancePipeline` use case move a page to its next step. *Reason:* each step commits on its own, and a crashed worker resumes from the outbox. **Review:** the new event's name and payload.
8. **A shared PostgreSQL composition helper** (`postgresContentAdapters`) is used by both apps. Each app still owns its `composition.ts`. *Reason:* both build exactly the same adapters. **Review:** acceptable, or should each app spell it out.
9. **`apps/worker` was created as CONTENT-MODULE-STRUCTURE.md describes**, but the repository-layout row in TECH-STACK.md was not edited. **Review:** add `apps/worker` there.
10. **`JobHandler` returns `Promise<unknown>`** (was `Promise<void>`), so use cases can be registered as jobs directly. **Review:** none expected.

### Sources and intake

11. **Placement is tracked separately from the pipeline state** (`placement: pending | placed | unplaced`). Pages of non-main editions stay unplaced until a curator places them. *Reason:* the index tree's page ranges are for the main edition. **Review:** AC on edition labels.
12. **Placement fills an open anchor draft** rather than creating a new version. **Review:** whether placement should be a reviewed change.
13. **Standard documents skip page reading** and go straight to standard extraction. **Review:** whether reading is needed for scanned standards.
14. **Legibility threshold 0.6** for flagging a page for a re-photo. **Review:** the value.
15. **An upload is idempotent on (source file ID, revision)**, and so is registering one. **Review:** none expected.

### Pipeline failures and retries

16. **Automatic retries resubmit at once**, with no back-off delay yet. The job for a delayed step exists (`content.pipeline-step`) but nothing schedules it. **Review:** the back-off policy.
17. **The pause window resets on resume**: the consecutive-failure count starts again from 0. **Review:** AC on pausing a source.
18. **A manual retry with `confirm: false` returns a cost estimate** from `DEFAULT_TYPICAL_USAGE` and the price table. **Review:** the typical-usage numbers.

### Candidates and Gate 1

19. **Candidates are not versioned**, but they keep a history of replaced contents and feedback (AC-C37). **Review:** whether a candidate edit needs its own review.
20. **Accepting a match is a light review**: the existing fact keeps its core, and the anchor is added as a reviewed draft. **Review:** whether accepting a match should re-review the anchor.
21. **A confident AI review of a candidate applies its proposal; a failed AI review sends it to the curator** with the doubts. **Review:** AC on AI review mode.
22. **Reviewer mode for fact cores comes from the candidate's source, then its subject.** **Review:** the precedence.
23. **An empty match shortlist goes straight to "new"** without an AI call. **Review:** none expected.

### Facts, merge and split

24. **A merge re-points links through derived link-set versions.** A split sends incoming links to the first part. Questions after a split follow the part that holds their anchor, otherwise the first part. **Review:** the split defaults.
25. **Only a curator links exhibits to facts** (extraction proposes crops only). **Review:** whether extraction should propose links.

### Questions and generation

26. **Generation units are single facts.** Group types other than `missing_step` are left out, so paragraph and multi-fact questions are not built. **Review:** priority.
27. **A closed source forces the paraphrase basis.** **Review:** AC on closed sources.
28. **Generated questions of types the run did not request are dropped as invalid** (counted in `droppedInvalid`). **Review:** none expected.
29. **The duplicate check is skipped when the fact has no existing questions.** **Review:** none expected.
30. **Marking defaults:**
    - the question-type classification;
    - peripheral facts default to 0 questions;
    - partial credit for ordering and matching is ceil(n/2);
    - blanks are tolerant of spelling by default.

    **Review:** each default.

### Review, Gate 2, spot checks and reports

31. **Review batches hold only questions created by generation runs.** Re-pointed and regenerated questions go to the curator queue. A failed batch requeues its questions to the curator with a doubt. **Review:** AC-C18.
32. **A spot-check failure puts a hold on the item** (`material_edit_awaiting_review`). **Review:** whether the item should come out of the live catalogue at once.
33. **Spot-check rates for non-written item kinds** use the same rates as written questions. **Review:** the rates.
34. **Problem reports: customers only** (parent or child actor). The hold at the threshold is placed in the same transaction. **Review:** whether staff may report too.
35. **Rebuilding the live catalogue is admin only.** **Review:** whether curators need it.
36. **A review batch's sample is stored as a set**, ordered by question and not by draw order. **Review:** none expected.

### AI routing and evaluation

37. **Shadow results are stored but never applied, and shadow tasks always go by batch.** **Review:** none expected.
38. **Setting a route or a shadow route requires a passing eval run.** The eval tooling that writes runs is not built, so in a fresh database routes can only be set after an `eval_runs` row is written by hand (`passed = 'true'`). Until then the routing adapter uses the `fallbackRoutes` given at composition (none by default). **Review:** how the first routes are seeded.
39. **Every AI output is checked against its task schema in the routing adapter.** Invalid output is a `charged_ai` failure carrying the issues. **Review:** none expected.
40. **A missing price counts as cost 0** rather than failing the task. **Review:** whether a missing price should fail fast.

### Database (`packages/db`)

41. **Relational by default**, per the decision log. JSONB holds only AI records and snapshots:
    - page transcription, quality and provenance;
    - the candidate's anchor, proposal and history;
    - AI task input and output;
    - the generation run log;
    - the index proposal;
    - question bodies, model answers and rubrics;
    - catalogue snapshots.

    **Review:** the column split per table.
42. **Actor refs are stored as text**: `staff:<id>`, `customer:<id>` or `system:<process>`. **Review:** whether you want separate kind and id columns.
43. **Standard references are stored as two parallel arrays** (`standard_ids`, `standard_node_ids`), with a GIN index on the node IDs. **Review:** or a join table.
44. **Every versioned item kind shares `item_holds` and `transition_log`**, keyed by `(item_kind, item_id)`. **Review:** none expected.
45. **Child rows are saved by delete and insert** (index nodes, versions, links, holds, transitions, batch questions, node texts). The root row's revision check guards concurrency. **Review:** whether to switch to diffed writes before version histories grow.
46. **JSONB dates are revived on read**: ISO-8601 UTC strings inside JSON values become `Date`. *Risk:* a text value that is exactly an ISO timestamp would also become a Date. **Review:** acceptable, or store dates in JSON with a marker.
47. **The exhibit region has no own page or continuation**: an exhibit crop lies on one page, so its region's page is the exhibit's page version. **Review:** whether exhibits can span pages.
48. **The routing table is one aggregate** (`ai_routing_tables`, id `default`). Its routes are rows in `ai_routes`, replaced on save. **Review:** none expected.
49. **Migration 0001 creates the `slaag_content` role** with grants on `content` and insert on `system.outbox`. The apps do not use it yet. **Review:** the grants, before turning it on.
50. **The `system` schema holds the outbox and `usage_limits`**; pg-boss keeps its own `pgboss` schema. **Review:** none expected.

### Contracts and apps

51. **Contracts check form, use cases check meaning.** Deep domain shapes are checked by the domain, not by Zod:
    - the rubric is accepted as an object with `formatVersion: 1`, and the domain's `RubricV1` validates it;
    - approve-time `edits` in `reviewItemVersion` are `unknown`.

    Every server function passes the parsed input to its use case, so a contract that drifts from a use case input fails typecheck. **Review:** whether the mobile API needs stricter schemas.
52. **Exhibit alternative images travel as base64** in the server function, and are decoded to bytes for the media store. **Review:** or a direct-to-R2 signed upload.
53. **The back office's minimal UI is in Afrikaans** with literal strings. Paraglide is not set up, so AC-X1 (no hard-coded user-facing text) is not met in these two screens. **Review:** set up i18n before building more screens.
54. **Domain errors map to HTTP-ish codes** in `apps/backoffice/src/server/errors.ts`: 403 not authorised, 404, 409 conflict, 422 rule broken. The message is the i18n key. **Review:** the mapping.
55. **The outbox relay runs in the worker's main loop**: every 50 ms while events flow, every 1 s when idle. A failing handler stops its batch so that ordering is kept, and the event is retried with its attempts counted. **Review:** poison-event handling; there is no dead-letter yet.

## Doc conflicts found

- **Catalogue contract location**: it is placed in `public/`, but the domain must use it. Handled as assumption 2.
- **TypeScript 7 vs dependency-cruiser**: the stack names the latest TypeScript, but dependency-cruiser 18 rejects TS 7. Pinned to TS 6.0. **Review:** upgrade once dependency-cruiser supports TS 7.
- **`apps/worker`** is described in CONTENT-MODULE-STRUCTURE.md but missing from the TECH-STACK.md layout row. See assumption 9.
