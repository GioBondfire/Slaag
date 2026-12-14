# Content: first-pass implementation notes

This file goes with the first-pass implementation of the Content bounded context. It records what is built, what is stubbed and what is left, the assumptions made where the design docs are silent or disagree, and how to run the checks. Each assumption gives its reason and **what to review**.

The code was then aligned with the Content design review (R1–R26 in [CONTENT-CONTEXT.md](CONTENT-CONTEXT.md) › Design review). [Alignment with the design review](#alignment-with-the-design-review-r1r26) gives the state of each point.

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

Migrations 0003–0005 add `NOT NULL` columns without defaults (problem-report reporter, upload checksum). They assume those tables are empty, which holds before launch. **Review:** squash the migrations before the first real deployment.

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
| `shared/`: kernel (errors, ids, actor, money, aggregate, random, domain event), ports (UnitOfWork, EventPublisher, JobQueue, Clock), Drizzle unit of work, outbox publisher and relay, pg-boss job queue, fakes | Done |
| Content domain: sources, standards, ingestion, AI work, facts, questions, review, catalogue, events | Done |
| Content application: ports, application services, use cases (~60), queries, `createContentApplication` | Done (gaps listed under Left) |
| Inbound adapters: event handlers, jobs | Done |
| Outbound: in-memory fakes of every port | Done |
| Outbound: Drizzle repositories for all 25 aggregates, plus the catalogue projection | Done; round-trip tested on PostgreSQL 16 |
| Outbound: Drizzle read models | Partly: see Left |
| Outbound: ContentAI routing adapter, pricing, task schemas (11 kinds), prompts | Done (prompts are drafts) |
| Outbound: Anthropic provider adapter | **Stub**: prompt loading and JSON extraction are real; `submit` throws |
| Outbound: OpenRouter provider adapter | Done for text tasks and page images (with an image URL resolver): real time, and the Batch API (about half price) for batch-urgency text tasks; jobs and results held in `content.ai_provider_results`. Tested on fake HTTP and PostgreSQL, not yet against OpenRouter |
| Outbound: Drive source repository, R2 media store (private and public areas), page renderer | **Stub** (`unconfigured*`, every call throws `NotConfigured`) |
| `public/`: ContentCatalogue (`resolveScope` → `ScopeResolution`, brand on every call), catalogue contract re-exported from the domain, published events | Done; `supportedTextbooks` left (R1) |
| Entry points (R19): `@slaag/core/content` (public only), `/server` (composition roots), `/worker` (apps/worker) | Done; enforced by dependency-cruiser and a fixture test |
| `packages/db`: `content` and `system` schemas, migrations 0000–0006 (0001 is the context role, the rest are generated) | Done; applied to PostgreSQL 16 |
| `packages/contracts`: Zod inputs for every staff server function | Done |
| `apps/worker`: composition, Content jobs, outbox relay loop | Done; smoke-started against PostgreSQL |
| `apps/backoffice`: composition, staff-auth middleware, ~55 server functions, two minimal routes | Done (UI minimal; real staff sign-in left) |

Tests: 105 in memory (domain, use-case rules, flows, media, the ContentAI contract against the fake and the routing adapter, the Anthropic helpers, the unit of work, staff auth, the dependency-rule fixtures), plus 5 on PostgreSQL:

- a repository round trip of every aggregate;
- the main flow from upload to live catalogue, entirely on Drizzle repositories, read models and the outbox relay;
- the vertical slice: a double-clicked candidate approval is applied once, and Prep finds the fact only under a licence;
- two curators editing one fact core at once: one wins, one open draft.

## Done: where things are

- **Domain** (`packages/core/src/content/domain/`): aggregates with `storedRevision`, `snapshot()`, `markSaved()` and `raise()`/`pullEvents()`. `VersionedItem` holds versions, holds, retirement and the transition log for fact cores, anchors, link sets, questions and exhibit alternatives.
- **Application** (`application/`): every use case is `(deps) => async (input: { actor, … })`. It authorises first, then writes inside `deps.uow.run` (or `withAiDispatch` when it queues AI tasks). `commit(ctx, repo, …aggregates)` saves each aggregate and publishes its events in the same transaction. The services in `application/services/` hold logic shared by several use cases (AI dispatch, pipeline steps, review routing, placement, catalogue recalculation…).
- **Pipeline progression** runs on events: each step's success raises an event, and the handlers in `adapters/inbound/event-handlers/` start the next step (for example `PageVersionRendered` leads to reading).
- **The live catalogue** is recalculated inside the transaction of every use case that changes liveness (R4). No event handler updates it.
- **Lineage**: `MergeFacts` and `SplitFact` re-point questions in their own transaction (R6), through `application/services/lineage-questions.ts`.
- **AI tasks** are queued inside the transaction, handed to ContentAI after commit, and collected by the worker every 5 s (`collectAiResults`, which returns at once when no task is outstanding), with the minute `content.collect-ai-results` schedule as a fallback. Each result is stored, acknowledged, then recorded by the recorder for its task kind.
- **Drizzle repositories** (`adapters/outbound/drizzle-repositories/`): `rootRepository` covers a root row with optimistic revision checks, plus child tables. `versioned-support.ts` maps `Version<T>`, holds and transitions. `contentRepositories(tx)` binds all of them to one transaction.
- **Composition**: `postgresContentAdapters({ db, providers, pricing })` builds Content's outbound adapters on PostgreSQL. Both apps' `composition.ts` call it.

## Stubbed

| What | Where | Behaviour now | To make it real |
|---|---|---|---|
| Anthropic provider | `content-ai/anthropic/anthropic-content-ai.ts` | `submit` loads the prompt (so a missing prompt version fails early), then throws. `loadPrompt`, `promptPath` and the JSON extraction in `translate.ts` are real and tested | Message Batches API call per task, `collect` from batch results, and the usage figures for Pricing |
| Prompts | `content-ai/prompts/*.v1.md` (shared by every provider) | Drafts for all 11 task kinds | Curator review; then judged from production signals (`RoutePerformance`, R14) |
| Prices | `adapters/content-ai-from-env.ts` | Real-time OpenRouter tasks cost what OpenRouter bills (`usage.cost`). Batch results carry no per-request cost in OpenRouter's documented example, so they are priced from `OPENROUTER_PRICES` at half price; estimates use the same table. Any other provider's model costs 0 | Prices for other providers' models (config) |
| OpenRouter: source files and images | `content-ai/openrouter/openrouter-content-ai.ts` | `index_proposal` and `standard_extraction` (Drive PDFs) fail as charged without a call. `page_reading` and `ai_review` with a page image need `imageUrl`, which composition does not pass yet (no media store), so they fail the same way | Pass `imageUrl` once the R2 media store exists; send PDFs (or rendered pages) for the file tasks |
| Source repository (Drive), media store (R2), page renderer | `adapters/outbound/unconfigured.ts` | Throws `NotConfigured`. Uploads can be registered, but rendering fails (recorded on the upload and retried, assumption 16a), so the pipeline stops at render until these exist | Drive API adapter, R2 adapter (signed URLs per audience), PDF/image renderer with spread splitting |
| Staff sign-in | `apps/backoffice/src/server/middleware/staff-auth.ts` | Development only: `STAFF_AUTH_DEV=1` plus `x-dev-staff-user`/`x-dev-staff-roles` headers; otherwise every staff call is refused | Better Auth with staff Google sign-in, allow-list and roles (Identity & Access context) |
| Read models | `drizzle-queries/read-models.ts` | Coverage, spot-check error rates, run log, traceability, exhibits needing alternatives and route performance throw `ReadModelNotImplemented`. All of these work in memory | SQL for each (see Left) |
| Route performance signals | `in-memory-read-models.ts` | Tasks and cost per task kind and route are counted. Spot-check error rate, curator edit and reject rates, problem reports and AI-reviewer doubt rate are `null` | Compute each from versions, spot checks and reports |

## Left (not built)

- **Use cases and jobs**
  - The `standard_node_match` recorder (later-language standard extraction matching).
  - `RetireReplacedQuestions` inside approve and reject of regenerate-run drafts (R7), and the generation-run lock (no-race row 22).
  - The `draw-spot-check-sample` job: spot checks are drawn inline when an item is auto-approved.
  - The re-check list after an auto-approval pause (R13). `SpotCheckTally` records `lastHealthyAt`; no query lists the items yet.
  - `supportedTextbooks` and the "textbook not supported" reason in `ScopeResolution` (R1).
  - `ClaimPage` (R8): page versions are still attached to a page when rendered, and a new version supersedes at once.
  - Placement keyed to the index-tree revision, and locked manual placement (R9).
  - The unplaced-page shortlist and `RecheckAfterPlacement` (R12).
  - Durable AI task states with a ticket, input revision and recovery job (R10). Tasks have `queued → submitted → done/failed → recorded/ignored`.
  - The generation manifest and run end states (R11).
  - Pinned input versions on questions (R5), and pinned-version link tables with the 50/200/500 limits (R21).
  - The monthly Content AI budget and the 20-tasks-at-once limit (R24).
  - Index-node identity records (rename, move, split, merge, delete) and the shared boundary page (R22).
  - Standards imports from several documents into one tree (R22).
  - The question-type table as one source (R23 §4.4), and *part of* renumbering after merge and split.
- **Generation**: group and paragraph questions over several facts (units are single facts only; see Generation below).
- **Retries**: the other no-AI-cost steps in the design (placement, shortlist search) run inside other steps' transactions and do not fail on their own yet, so only rendering and transient AI failures retry automatically (assumptions 16, 16a).
- **SQL read models**: coverage, spot-check error rates, generation run log, traceability, exhibits needing alternatives, provider comparison.
- **Outbox fan-out through pg-boss**: the relay runs handlers in-process in the worker.
- **The database role in use**: migration 0001 creates `slaag_content` with grants on `content`, but the apps still connect as the `DATABASE_URL` user.
- **Concurrency tests** on PostgreSQL for no-race rows 22 and 23, and the failure-injection tests (R20). Rows 19–21 are covered (see Database).
- **A context-scoped unit of work that includes the job queue** (R20). Jobs are still enqueued outside the transaction, and `record-page-reading` still calls `MediaStore.crop` inside one.
- **Real contract runs** of ContentAI against a provider sandbox: the suite exists, but runs only against the fake and the routing adapter.
- **Back-office UI**: three screens (pipeline status; review queue with Gate 1 buttons; render failures with retry and resume, assumption 16a). Every other screen still needs building on the server functions that exist.
- **Back-office browser checks**: on 2026-12-11 Playwright drove the dev server against seeded PostgreSQL. It covered signed out (401 page), moderator (403 page), and a curator who approved, accepted a match for and rejected candidates, switched queue tabs and followed the nav links. That run found and fixed a silent failure on refused decisions and a Mantine hydration mismatch. Still left:
  - The review queue row does not say whether a match was proposed, so "Aanvaar pasmaat" shows on every candidate and answers `error.candidate.no_match_proposed` when there is none. Add the proposal to `ReviewQueueRow` and hide the button.
  - The browser run is a script outside the repository; there is no Playwright suite in CI yet.
- **Repository write efficiency**: child rows are deleted and reinserted on every save. That is correct but wasteful for items with long version histories.
- **Worker run checks** (2026-12-11, local PostgreSQL). The real worker started, created the pg-boss schema, queues and the minute schedule, relayed the pending outbox and stopped cleanly on SIGTERM. With fake AI and file adapters swapped into its own wiring, it took a 3-page upload to Gate 1 by itself in about 2.5 minutes, with no relay errors. Found:
  - **Fixed: one failing event stopped all event delivery, silently.** The relay now keeps order per aggregate, logs failures, backs off and parks (assumption 65). Re-run: the bad event was retried after 1, 2, 4, 8 and 16 s, an event with another key was delivered at once, and one with its key waited.
  - **Fixed: `content.pipeline-step` and `content.close-review-batch` were registered but never sent.** Both are gone. Automatic retries now wait RetryPolicy's delay through `retryAt` and the minute `content.run-due-retries` sweep (assumption 16). `closeReviewBatch` was a safety net for something that cannot happen: the last sample's verdict closes its batch in the same transaction.
  - **Fixed: each AI step waited up to a minute** for the minute result poll. The worker now collects every 5 s in its own loop (assumption 66); the minute schedule stays as a fallback.
  - **Fixed: overlapping queries on one transaction client.** The `Promise.all` calls inside a unit of work now use `inSequence` (`shared/kernel/in-sequence.ts`), and `pnpm test:db` fails if pg warns about overlapping queries (`test/db-setup.ts`).
- **`apps/web`**, Prep, `usage-limits` and the other contexts.

## Alignment with the design review (R1–R26)

State of each design-review point in the code. **Aligned**: built as the docs describe (assumptions listed). **Partial**: the main rule is built, and the gap is named. **Left**: not built yet.

| Point | State | In the code / what is missing |
|---|---|---|
| R1 Supported textbook | Left | No `supportedTextbooks`, no "no testable content" marking, no current-term rule |
| R2 Scope resolution | Partial | `resolveScope` returns `ScopeResolution` (covered, partial, unavailable with reason; covered and missing parts). The "textbook not supported" reason waits for R1, and index-node identity records wait for R22 (assumption 60) |
| R3 Scope-relative importance | Aligned | Strongest anchor in scope at call time, ties by tier, weight, then anchor ID. `sessionBundle` serves a question only if all its facts are in scope |
| R4 Catalogue in the same transaction | Aligned | Every liveness change recalculates in its own transaction, candidate approval included; the catalogue event handler is gone. Licences are read at query time (assumption 62) |
| R5 Pinned input versions | Left | Questions record fact and anchor IDs, not the versions they were written from |
| R6 Lineage inside merge and split | Aligned | Minor: approved at once, stays live. Material: Gate 2 and held. Split follows anchors; unclear mappings are material (assumption 25). Tested: a minor merge stays live with no handler run |
| R7 Retire replaced questions in approve/reject | Left | The regenerate mode and its retirement are not built |
| R8 `ClaimPage` | Left | Rendering still attaches page versions to pages, and a new version supersedes at once |
| R9 Placement keyed to the tree revision | Left | Placement status exists, but is not keyed to the tree revision, and manual placement is not locked |
| R10 Durable AI task states | Partial | Tasks are queued in the transaction, dispatched after commit, swept after a crash and recorded idempotently (assumption 6). No ticket, input revision, `discarded` state or recovery job |
| R11 Generation manifest | Left | AI review applies to the draft version it reviewed, but there is no manifest and no run end states |
| R12 Unplaced-page shortlist | Left | |
| R13 AI review rules | Aligned | Sample 10% rounded up, at least 5; error rate over the last 50 checks, pause from 20; a pause beats the mode, including verdicts in flight. The re-check list is left (assumptions 40–41) |
| R14 No evaluation gate | Aligned | Routes are set freely by an administrator. Eval runs are removed, and `RoutePerformance` replaces `ProviderComparison`; most of its signals are not computed yet (see Stubbed) |
| R15 Caller context | Partial | Brand on every catalogue call; `reportProblem` carries the reporter and serving session; back-office queries check the staff role. Prep vouches for the serving (assumption 37). The before/after-answer field split is Prep's to do |
| R16 Private and public media | Aligned | Two areas, short-lived staff links, publish and unpublish after commit (assumption 59). Tested: a closed crop is never public, closing a source unpublishes, an expired link is refused. The real R2 adapter is a stub |
| R17 No-race rows 19–23 | Partial | Rows 19–21 and 23 are enforced (assumption 56); rows 19 and 20 are race-tested on PostgreSQL. Row 22 waits for R7. Report rules (3 accounts, one open per account and version, client ID) are built |
| R18 Modules | Aligned | AI work split out of ingestion; review batches and problem reports in the question bank; the catalogue contract in the domain |
| R19 Entry points | Aligned | `content`, `content/server`, `content/worker`, enforced by dependency-cruiser, with fixture tests that prove a violation fails |
| R20 Unit of work and outside calls | Partial | Only a successful run commits. The job queue is not part of the unit of work, page reading still crops inside a transaction, and there are no failure-injection tests |
| R21 Pinned link tables and limits | Left | |
| R22 Index identity, standards, language | Partial | One language per fact on merge, match and combine. Index-node identity records, the shared boundary page and multi-document standard trees are left |
| R23 Question types and link rules | Partial | *Elaborates*/*part of* loops are refused; rubric key-point facts must be the question's own. The question-type table as one source and *part of* renumbering are left |
| R24 AI budget | Left | |
| R25 Upload checksum | Aligned | Drive file ID and SHA-256, idempotent on both; changed bytes are flagged (assumption 15) |
| R26 Hard-case tests | Partial | Tests for R4/R15 (vertical slice), R6 (minor merge), R16, R17 (reports, rows 19–20) and R25. R1, R7, R10/R11 and R21 cases wait for their features |

## Assumptions, by area

Each entry gives the assumption, the reason, and **Review:** what to check.

### Architecture and layering

1. **`application/services/` is an added folder** beside use cases and queries. It holds logic shared by several use cases (AI dispatch, pipeline steps, review routing, placement, catalogue recalculation, versioned-item helpers). *Reason:* the module structure has no place for shared application logic, and copying it into each use case would drift. **Review:** keep the folder, or fold each service into a named use case.
2. **The catalogue contract is defined in the domain and re-exported by `public/catalogue-contract/`** (R18): rubric format and question types in `domain/questions/`, effective importance in `domain/facts/`, `FactRef`, `LiveQuestion` and `ScopeResolution` in `domain/catalogue/`. **Review:** none expected; this resolves the earlier doc conflict.
3. **`IdGenerator` port instead of `repository.nextId()`.** *Reason:* IDs are needed before any repository is touched (events, crops), and a fixed sequence keeps tests deterministic. **Review:** naming only.
4. **A `PageRenderer` port was added** (beside `SourceRepository`). *Reason:* rendering is a separate concern from fetching files, and has its own fake. **Review:** whether it belongs inside the source repository port.
5. **`acknowledge()` on ContentAI.** Collected results are acknowledged only after they are stored, so a crash between collecting and storing loses nothing. **Review:** that this matches the provider batch semantics you expect.
6. **AI tasks are queued in the transaction and dispatched after commit**, with a sweep in `collectAiResults` for queued tasks a crash left behind. Task IDs are deterministic (`kind:subjectKey:attempt`; shadows add `#shadow`), so recording is idempotent. **Review:** the at-least-once story in ARCHITECTURE.md.
7. **Pipeline progression goes through outbox events.** The new event `PageVersionRendered` and the `AdvancePipeline` use case move a page to its next step. *Reason:* each step commits on its own, and a crashed worker resumes from the outbox. **Review:** the new event's name and payload.
8. **A shared PostgreSQL composition helper** (`postgresContentAdapters`) is used by both apps. Each app still owns its `composition.ts`. *Reason:* both build exactly the same adapters. **Review:** acceptable, or should each app spell it out.
9. **`apps/worker` was created as CONTENT-MODULE-STRUCTURE.md describes**, but the repository-layout row in TECH-STACK.md was not edited. **Review:** add `apps/worker` there.
    - The worker imports `@slaag/core/content/worker` for handlers and jobs and `/server` for composition. The back office imports `/server` only.
10. **`JobHandler` returns `Promise<unknown>`** (was `Promise<void>`), so use cases can be registered as jobs directly. **Review:** none expected.

### Sources and intake

11. **Placement is tracked separately from the pipeline state** (`placement: pending | placed | unplaced`). Pages of non-main editions stay unplaced until a curator places them. *Reason:* the index tree's page ranges are for the main edition. **Review:** AC on edition labels.
12. **Placement fills an open anchor draft** rather than creating a new version. **Review:** whether placement should be a reviewed change.
13. **Standard documents skip page reading** and go straight to standard extraction. **Review:** whether reading is needed for scanned standards.
14. **Legibility threshold 0.6** for flagging a page for a re-photo. **Review:** the value.
15. **An upload is identified by its Drive file ID and the SHA-256 of its bytes** (R25).
    - Registering reads the whole file once to compute the checksum. The same bytes again return the existing upload.
    - New bytes under a file ID that is already registered are refused (`error.upload.file_changed`), since a correction must be a new file.
    - Rendering checks the bytes again; a mismatch is recorded as a render failure that is never retried (`error.upload.checksum_mismatch`).
    - Tables of contents and standard documents still carry a caller-supplied revision label; their `FileRef.checksum` is `null`.

    **Review:** whether the checksum should come from Drive's `sha256Checksum` metadata instead of reading the file, and whether to extend checksums to tables of contents and standards.

### Pipeline failures and retries

16. **Automatic retries wait RetryPolicy's delay** (1 min → 10 min → 1 h, from `ContentSettings`). `handleStepFailure` stores the due time on the failed page version (`failure.retryAt`, column `failure_retry_at`), and the worker's minute sweep `content.run-due-retries` (`runDueRetries`) resubmits each due page in its own transaction. A retry that falls due while its source is paused waits until a curator resumes it, then runs at the next sweep (before, a paused source got no automatic retry at all). A manual retry clears the scheduled one. *Reason:* the schedule is committed with the failure, so it survives a worker restart and can be shown in the back office; a minute's precision is enough for these delays. A delayed pg-boss job was not used because pg-boss sends outside our transaction (R20). **Review:** the delays, and running held retries after a resume.
16a. **Render failures are recorded on the upload, not on page versions.** Page versions are made from the rendered images (a photographed spread becomes two), so none exists when rendering fails. `renderPages` catches a failed fetch, render or image store and records it on the upload (`renderAttempts`, `renderFailure`; columns `render_*`, migration 0009). The failure counts towards pausing the source, and `RetryPolicy`'s no-AI-cost delays (1 min → 10 min → 1 h) set `retryAt` for the same minute sweep, which retries due uploads before page versions. After the last automatic attempt the upload waits for a curator: `retryRender` (no cost to confirm). A file whose bytes changed in Drive is recorded but never retried (R25: register the corrected file as a new upload). The pipeline status lists render failures with `pageVersionId: null` and `step: "render"`; a successful render resets the source's failure count, like other steps. An upload waiting for a retry is not rendered by a repeated `UploadRegistered` delivery. *Reason:* before, a render failure threw: the outbox retried it about ten times within 8.5 min, then parked it, and it showed nowhere in the pipeline status. **Review:** that the design's `Registered → Rendered` page-version step is tracked on the upload instead, and the back-office screen *Omskakelfoute* (`/content/render-failures`), which lists each failed render with its reason, attempts and next automatic try. *Probeer nou* calls `retryRender` and is disabled for a changed file; *Hervat bron* resumes a source paused by repeated failures, because no other screen offers resume yet. The pipeline status row carries `attempts` and `retryable` for this.
17. **The pause window resets on resume**: the consecutive-failure count starts again from 0. **Review:** AC on pausing a source.
18. **A manual retry with `confirm: false` returns a cost estimate** from `DEFAULT_TYPICAL_USAGE` and the price table. **Review:** the typical-usage numbers.

### Candidates and Gate 1

19. **Candidates are not versioned**, but they keep a history of replaced contents and feedback (AC-C37). **Review:** whether a candidate edit needs its own review.
20. **Accepting a match is a light review**: the existing fact keeps its core, and the anchor is added as a reviewed draft. The fact must be in the candidate's language (R22). **Review:** whether accepting a match should re-review the anchor.
21. **A confident AI review of a candidate applies its proposal; a failed AI review sends it to the curator** with the doubts. **Review:** AC on AI review mode.
22. **Reviewer mode for fact cores comes from the candidate's source, then its subject.** **Review:** the precedence.
23. **An empty match shortlist goes straight to "new"** without an AI call. **Review:** none expected.

### Facts, merge and split

24. **A merge re-points links through derived link-set versions.** A split sends incoming links to the first part. **Review:** the split default for incoming links.
25. **Questions follow lineage inside the merge or split** (R6).
    - With a minor change, the new question version is approved at once (approval `derived`), so the question stays live.
    - With a material change, the version goes to Gate 2 and the question is held (`material_edit_awaiting_review`).
    - A minor change is treated as material when the question already has an open draft, so a curator's pending edit is never approved by accident.
    - After a split, a question goes to the part its anchors landed on. If they landed on several parts or on none, the change is material and the question points at the first part it landed on (or the first part) until Gate 2.

    **Review:** the open-draft rule and the split fallback.
26. **Approving a new version releases a `material_edit_awaiting_review` hold.** This also releases a hold placed by a failed spot check. **Review:** whether a spot-check hold should need an explicit release.
27. **Link loops are checked against live and draft links** of the facts reachable by *elaborates* or *part of* (R23). A draft that is later rejected may therefore block a link it would not have looped with. **Review:** acceptable, or live links only.
28. **Only a curator links exhibits to facts** (extraction proposes crops only). **Review:** whether extraction should propose links.

### Questions and generation

29. **Generation units are single facts.** Group types other than `missing_step` are left out, so paragraph and multi-fact questions are not built. **Review:** priority.
30. **A closed source forces the paraphrase basis.** **Review:** AC on closed sources.
31. **Generated questions of types the run did not request are dropped as invalid** (counted in `droppedInvalid`). **Review:** none expected.
32. **The duplicate check is skipped when the fact has no existing questions.** **Review:** none expected.
33. **Marking defaults:**
    - the question-type classification;
    - peripheral facts default to 0 questions;
    - partial credit for ordering and matching is ceil(n/2);
    - blanks are tolerant of spelling by default.

    **Review:** each default.

### Review, Gate 2, spot checks and reports

34. **Review batches hold only questions created by generation runs.** Material re-pointed and regenerated questions go to the curator queue. A failed batch requeues its questions to the curator with a doubt. The sample rule (10% rounded up, at least 5, all of a batch of 5 or fewer) already matched R13. **Review:** AC-C18.
35. **A spot-check failure puts a hold on the item** (`material_edit_awaiting_review`), released when a corrected version is approved (assumption 26). **Review:** whether the item should come out of the live catalogue at once.
36. **Spot-check rates for non-written item kinds** use the same rates as written questions. **Review:** the rates.
37. **Problem reports** (R15, R17).
    - Customers only, and the actor's brand must match the reporter's brand.
    - Content cannot see Prep's sessions, so **Prep vouches that the version was served** in `servedIn`. Content records the session and checks only that the question is licensed to the brand and that the version was once approved.
    - The client report ID is unique per account. A retry returns the existing report.
    - A second open report from the same account on the same version is ignored rather than refused; it returns the first report with `duplicate: true`.
    - The hold needs open reports from 3 different accounts on one version.
    - Every report saves the question, so concurrent reports on one question serialise on its revision. The loser gets a conflict and the app retries with the same client ID.
    - Approving any newer version of the question closes older versions' open reports as `fixed`. When none are left open, the problem-report hold is released.

    **Review:** whether Content should check the serving against a Prep port, and whether staff may report too.
38. **Rebuilding the live catalogue is admin only.** **Review:** whether curators need it.
39. **A review batch's sample is stored as a set**, ordered by question and not by draw order. **Review:** none expected.
40. **The spot-check error rate is counted over the last 50 checks since auto-approval was last resumed** (R13). The pause still needs at least 20 checks. Resuming clears the window; otherwise the next check after a resume would pause again at once. A lifetime count is kept as well. **Review:** whether resuming should clear the window.
41. **A pause beats the reviewer mode**: the pause is read when the AI verdict is applied, so verdicts already in flight go to the curator. This was already the case.

### AI routing

42. **Shadow results are stored but never applied, and shadow tasks always go by batch.** **Review:** none expected.
43. **Routes and challenger routes are set freely by a system administrator** (R14). The evaluation gate, the `eval_runs` table, its read port and `ai_routes.eval_run_id` are gone (migration 0002). `ProviderComparison` became `RoutePerformance`. Until a route is set, the routing adapter uses the `fallbackRoutes` given at composition (none by default). **Review:** how the first routes are seeded in each environment.
44. **Every AI output is checked against its task schema in the routing adapter.** Invalid output is a `charged_ai` failure carrying the issues. **Review:** none expected.
45. **A missing price counts as cost 0** rather than failing the task. **Review:** whether a missing price should fail fast.

45a. **OpenRouter is wired through the environment** (`contentAiFromEnv`, used by both composition roots). `OPENROUTER_API_KEY` registers the adapter, and every task kind gets a fallback route (prompt v1) until the routing table names one. The fallback models are `DEFAULT_OPENROUTER_MODELS`, taken from TECH-STACK.md › AI: Sonnet 5.5 for `page_reading` and `ai_review`; Opus 5.5 for `candidate_extraction` and `question_generation`; Haiku 5.5 for `match_judgement` and `duplicate_question_check`. The docs name no model for five kinds, so these are judgement calls: Opus for `regeneration`, `index_proposal` and `standard_extraction`; Sonnet for `model_answer_check` (a checking role, so not the producer's model); Haiku for `standard_node_match`. `OPENROUTER_MODEL` overrides every kind with one model (e.g. Haiku for cheap testing). `OPENROUTER_CONCURRENCY` caps calls in flight per process (default 4). Without the key, nothing changes. **Review:** the five judgement-call kinds; once the back office can set routes, set them in the routing table instead.
45b. **The OpenRouter adapter batches by default.** Real-time tasks, and batch tasks with a page image (the signed image link would expire before a batch runs), call chat completions at once in the background. Batch tasks store their request body in `content.ai_provider_results`; the worker's `collect` sends each model's waiting jobs as one OpenRouter batch once 200 wait or the oldest has waited 2 minutes (`OPENROUTER_BATCH_MIN_REQUESTS`, `OPENROUTER_BATCH_MAX_WAIT_MS`; `OPENROUTER_BATCH=off` runs everything real time), and checks each open batch at most once a minute through the paginated results endpoint. Reserving jobs for a batch is atomic (`FOR UPDATE SKIP LOCKED`), so two workers never send a job twice. Handling: a 400/404 on submit (no batch variant for the model) runs those jobs real time; a 413 halves the batch size; 429 and 5xx leave the jobs waiting and pause sending for a minute. A batch OpenRouter refuses after accepting it fails its jobs as charged (they would be refused again); an expired or cancelled batch, a job missing from a finished batch's results, a reservation older than 30 minutes and a batched job older than 30 hours fail as transient. A real-time call still pending after 10 minutes is taken as lost and fails transiently. Rate limits, timeouts and 5xx are transient; other 4xx are charged failures. **Review:** the 200-job / 2-minute send policy (OpenRouter reports a median batch time of 7 minutes).
45c. **Running out of AI credit stops the pipeline; a person resumes it** (decided by the product owner, 2026-12-14). A 402 (credit) or 401/403 (key refused) from OpenRouter, on a real-time call or a batch submit, holds the provider: a row in `content.ai_provider_holds`, seen by every process. Nothing fails. The job that hit it goes back to a queue with its request body; new jobs queue too; nothing is sent; open batches are still read (already paid for). The back office's pipeline page shows the hold (reason, since when, tasks waiting) with a **Resume** button (`resumeAiProvider`, administrator). On resume the queued jobs and waiting batches go out at the next collect; if credit is still short, the first call holds again. Staff are emailed once per hold (the process that starts it sends it), through the new `StaffAlerts` port: Amazon SES when `STAFF_ALERT_EMAILS` and `STAFF_ALERT_FROM` are set (`SES_REGION`, default eu-west-1; AWS credentials from the default chain; `BACKOFFICE_URL` for the link), otherwise the alert is only logged. The email is in English (it goes to staff; i18n is not set up) and is sent directly, not through a pg-boss job: a failed send is logged and the banner remains. **Review:** whether to also resume automatically (e.g. one probe call every few minutes); whether staff alerts should move to pg-boss jobs once the Notifications module exists.

### Database (`packages/db`)

46. **Relational by default**, per the decision log. JSONB holds only AI records and snapshots:
    - page transcription, quality and provenance;
    - the candidate's anchor, proposal and history;
    - AI task input and output;
    - the generation run log;
    - the index proposal;
    - question bodies, model answers and rubrics;
    - catalogue snapshots.

    **Review:** the column split per table.
47. **Actor refs are stored as text**: `staff:<id>`, `customer:<id>` or `system:<process>`. **Review:** whether you want separate kind and id columns.
48. **Standard references are stored as two parallel arrays** (`standard_ids`, `standard_node_ids`), with a GIN index on the node IDs. **Review:** or a join table.
49. **Every versioned item kind shares `item_holds` and `transition_log`**, keyed by `(item_kind, item_id)`. **Review:** none expected.
50. **Child rows are saved by delete and insert** (index nodes, versions, links, holds, transitions, batch questions, node texts). The root row's revision check guards concurrency. **Review:** whether to switch to diffed writes before version histories grow.
51. **JSONB dates are revived on read**: ISO-8601 UTC strings inside JSON values become `Date`. *Risk:* a text value that is exactly an ISO timestamp would also become a Date. **Review:** acceptable, or store dates in JSON with a marker.
52. **The exhibit region has no own page or continuation**: an exhibit crop lies on one page, so its region's page is the exhibit's page version. **Review:** whether exhibits can span pages.
53. **The routing table is one aggregate** (`ai_routing_tables`, id `default`). Its routes are rows in `ai_routes`, replaced on save. **Review:** none expected.
54. **Migration 0001 creates the `slaag_content` role** with grants on `content` and insert on `system.outbox`. The apps do not use it yet. **Review:** the grants, before turning it on.
55. **The `system` schema holds the outbox and `usage_limits`**; pg-boss keeps its own `pgboss` schema. **Review:** none expected.
56. **How each no-race row is enforced** (ARCHITECTURE.md rows 19–23, R17):
    - Row 19, one open draft per item: a partial unique index on each version table where the state is draft or in review, behind the root row's optimistic revision. Tested on PostgreSQL.
    - Row 20, a candidate resolved once: the candidate's optimistic revision acts as the conditional update. Tested on PostgreSQL (the double-clicked approval).
    - Row 21, one current page version: one `pages` row per (source, edition, printed page), unique, holding the current version ID. Spread sides are not part of the key, because a page is identified by its printed number. Not race-tested.
    - Row 22: left with R7.
    - Row 23: reports, review resolution and retirement all save the question row; unique indexes on (question, version, account) for open reports and on (account, client report ID). Tested in memory only.

    **Review:** the spread-side question for row 21.

### Contracts and apps

57. **Contracts check form, use cases check meaning.** Deep domain shapes are checked by the domain, not by Zod:
    - the rubric is accepted as an object with `formatVersion: 1`, and the domain's `RubricV1` validates it;
    - approve-time `edits` in `reviewItemVersion` are `unknown`.

    Every server function passes the parsed input to its use case, so a contract that drifts from a use case input fails typecheck. **Review:** whether the mobile API needs stricter schemas.
58. **Exhibit alternative images travel as base64** in the server function, and are decoded to bytes for the media store. **Review:** or a direct-to-R2 signed upload.
59. **Media** (R16).
    - `MediaStore` has `putPrivate`, `crop`, `signedStaffUrl`, `publish`, `unpublish` and `publicUrl`. `crop` is an addition: page reading needs it.
    - `publicUrl` is computed without a call out, so the catalogue writes the link inside its transaction.
    - The recalculation then raises `ExhibitMediaChanged`. After commit, its handler runs `SyncExhibitMedia`, which reads the exhibit's current state, publishes the object learners may see and unpublishes every other object of the exhibit. A late or repeated event therefore does the right thing.
    - Staff links come from the `staffMediaUrl` query (curator). The adapter also refuses non-staff actors.
    - A retired exhibit shows nothing to learners.

    **Review:** the new event, and whether `SyncExhibitMedia` should be a pg-boss job rather than an outbox handler.
60. **`resolveScope` coverage** (R2). A part (index node or page range) is covered when it has at least one live fact. Coverage is computed with one catalogue query per part. **Review:** whether "covered" should use the coverage thresholds instead, and the query count for large selections.
61. **`lineage` takes the brand but does not use it.** Lineage is about fact IDs and is not licensed. **Review:** none expected.
62. **The licence is checked on every catalogue read**, so granting or revoking one needs no catalogue update. R4 lists licence changes among the in-transaction updates; reading the licence each time gives the same result. **Review:** acceptable, or project licences into the catalogue.
63. **The back office's minimal UI is in Afrikaans** with literal strings. Paraglide is not set up, so AC-X1 (no hard-coded user-facing text) is not met in these three screens. Reason keys the system writes (such as `error.upload.checksum_mismatch`) are mapped to text in the screen; provider messages show as they are. **Review:** set up i18n before building more screens.
64. **Domain errors map to HTTP status codes** in `apps/backoffice/src/server/errors.ts`: 401 not signed in (or sign-in not configured), 403 not authorised, 404, 409 conflict, 422 rule broken; anything else stays 500 with the key `error.unexpected`, so internal messages never reach the client. `rethrowForClient` sets the response status (server-only, through `createServerOnlyFn`) and rethrows a serialisable `ClientError` whose message is the i18n key; the staff-auth middleware uses it too, so a refused page load is answered 401/403, not 500. Pages show `ErrorNotice` (the router's `defaultErrorComponent`, inside the app shell for the root): "Geen toegang" for refusals, "Iets het skeefgeloop" otherwise. A decision refused on the review page (e.g. 422) is shown in an alert above the queue. Checked against `pnpm build` and in a browser (Playwright). **Review:** the mapping, and the placeholder Afrikaans copy until i18n is wired.
65. **The outbox relay runs in the worker's main loop**: every 50 ms while events flow, every 1 s when idle. Order is kept **per order key**, not globally: the publisher stores the key of the aggregate that raised each event (`contentEventOrderKey` in `content/domain/events.ts`: upload, page version, index tree, candidate, item, exhibit…), and a pass takes the oldest waiting event of each key. A failing handler is logged, and its event is retried after 1 s, doubling up to 5 min, while only its own key waits. After 10 attempts (about 8.5 min) the event is **parked**: `parked_at` and `last_error` are set, it is no longer retried, and later events of its key move on. Clearing `parked_at` and `attempts` re-queues it. Rows that were waiting when migration 0007 ran keep one key per context (the old order). *Reason:* a single bad event froze every event in the worker, silently (found in the 2026-12-11 worker run). **Review:** the key of each event type; whether a parked event should still hold back its key; the attempt limit and back-off; and the missing screen or alert for parked events (they show only in the worker log and the table).
66. **The worker collects AI results every 5 s** (`AI_COLLECT_EVERY_MS`), in a loop of its own beside the outbox relay so a slow provider call never holds up events. `collectAiResults` first checks for an outstanding task (queued, submitted, or collected but not recorded) and returns without asking the provider when there is none. The minute pg-boss schedule stays as a fallback. *Reason:* each AI step waited up to a minute for the schedule (about 60 s per step in the 2026-12-11 worker run). **Review:** the interval. When the real Anthropic adapter is built, it should check Batch API status with the provider at most about once a minute even when asked every 5 s, while real-time results are returned at once.

## Doc conflicts found

- **Catalogue contract location**: resolved by R18 (defined in the domain, re-exported by `public/`). See assumption 2.
- **`reportProblem` signature**: CONTENT-CONTEXT.md §9.1 omits the client report ID, while the `ProblemReport` row and R17 require one. The published call takes `clientReportId`.
- **TypeScript 7 vs dependency-cruiser**: the stack names the latest TypeScript, but dependency-cruiser 18 rejects TS 7. Pinned to TS 6.0. **Review:** upgrade once dependency-cruiser supports TS 7.
- **`apps/worker`** is described in CONTENT-MODULE-STRUCTURE.md but missing from the TECH-STACK.md layout row. See assumption 9.
