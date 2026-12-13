# Content Module: Folders and Files

The planned source layout for the Content context, file by file. It follows the inventory in [CONTENT-CONTEXT.md](CONTENT-CONTEXT.md) and the repository layout in [../TECH-STACK.md](../TECH-STACK.md) (one pnpm monorepo: `apps/web`, `apps/backoffice`, `packages/core`, `packages/db`, `packages/contracts`). Nothing here is built yet; names may change when code is written, but the **rings and dependency direction must not**.

## Rules this layout enforces

- **Dependencies point inward:** `domain` imports nothing outside `domain` except the **shared kernel** (`shared/kernel/`: IDs, `Actor`, `Result`, money, dates; nothing context-specific); `application` imports `domain`; `adapters` import `application` and `domain`. Checked by a dependency-rule lint in CI. The domain never imports `public/`; `public/` re-exports domain definitions (Content design review, code structure, 2026-12-10).
- **The tree below is the target map, not a scaffold.** Files and ports are added when a real use case needs them; a read port may serve a group of related screens. The first Content build step is the **vertical slice** (see the end of this file).
- **Three entry points, each for one kind of caller** (design review R19), enforced by the package's `exports` list and a lint rule:

  | Import path | Contains | Who may import it |
  |---|---|---|
  | `@slaag/core/content` | `public/`: the `ContentCatalogue` and the catalogue contract (fact references, live questions, rubric format) | Any context (Prep, Account) |
  | `@slaag/core/content/server` | `createContentApplication(adapters)`, `contentRepositories(tx)` | Only the apps' composition-root files |
  | `@slaag/core/content/worker` | Content's job and event-handler registrations | Only `apps/worker` |

  A test proves Prep fails to compile if it imports from `/server` or `/worker`. **Owners of data shapes:** the catalogue contract belongs to Content (`public/`); back-office screen inputs and outputs belong to `apps/backoffice`; AI provider request and response formats belong to Content's AI adapter (`adapters/outbound/content-ai/`).
- **Good modularisation, but performance comes first** (owner's rule, R19): contexts stay in one process and one database, call each other in-process; inside a context one transaction may span several aggregates where correctness or speed needs it (e.g. the catalogue update, R4). Across contexts, reads are in-process and writes go through events (R20). We do not design for splitting Content into its own service.
- **One use case per file**, named after the operation. One query service per file.
- **Inbound adapters are one thin step:** validate input, **authenticate** (resolve the request context: who is calling, with which role), call one use case or query, present the result.
- **Use cases authorise.** Each use case receives the actor and enforces its own permission rule (e.g. only a system administrator may grant a brand licence; only curators may approve). The rule lives once, next to the operation, and holds however the use case is called: server function, REST route, job or script.
- **Framework-bound inbound adapters live in the app; framework-free ones live with the context.** TanStack Start server functions only work inside the app that serves them, so they sit in `apps/backoffice`; `packages/core` stays free of the framework (TECH-STACK.md). Job and event handlers use only the framework-free job service, so they sit in `content/adapters/inbound/` and `apps/worker` registers them.
- **Each app owns its server functions.** `apps/web` (parents and children) and `apps/backoffice` (staff) never share a server function, even when both call the same use case: each app has its own authentication, its own input and output shapes and its own exposure. What is shared is the use cases (`packages/core`), the Zod input and output schemas (`packages/contracts`) and small helpers (for example error mapping). The duplication is a few lines per function.
- **Inbound adapters receive the use cases they call through the composition root, never by importing them.** A server function or handler calls `deps.content.mergeFacts(...)`, where `deps.content` is an object of Content's use cases and queries, handed in at startup exactly like the ports, which keeps server functions free of import paths into Content's internals. (The earlier claim that a later split into a separate service would only change the composition root was removed, R19: a split would also need service-to-service authentication, network error handling, slower calls, a new channel for events and a different way to keep the catalogue in step.)
- **Provider IDs, prompts and payload formats live only in outbound adapters.**
- **Tests sit next to what they test** (`*.test.ts`); adapter contract suites run against both the fake and the real adapter.

## Where the Content code lives

```
slaag/
├── packages/
│   ├── core/src/
│   │   ├── content/                 ← the Content context (sections below)
│   │   ├── usage-limits/            ← generic module used by Content's callers (Prep) — see end
│   │   └── shared/                  ← shared ports (UnitOfWork, EventPublisher, JobQueue, Clock) and their adapters; ids, Result types — see end
│   ├── db/src/schema/content/       ← Drizzle tables for Content (+ migrations/)
│   └── contracts/src/content/       ← Zod schemas the back office and mobile API share (only what crosses HTTP)
├── apps/
│   ├── backoffice/src/              ← inbound adapters: server functions + UI routes for curators
│   ├── web/src/                     ← no Content UI; Prep's endpoints call ContentCatalogue in-process
│   └── worker/src/                  ← entry point that registers Content's job and event handlers *
└── docs/logical-design/             ← ARCHITECTURE.md, CONTENT-CONTEXT.md, this file
```
\* `apps/worker` makes explicit the separate worker container that TECH-STACK.md already decides ("separate worker container from the same codebase"); add it to the repository-layout row when the repo is created.

## `packages/core/src/content/`

```
content/
├── index.ts                                  ← @slaag/core/content: re-exports public/ only (R19)
├── server.ts                                 ← @slaag/core/content/server: createContentApplication, contentRepositories
│                                               (composition roots only)
├── worker.ts                                 ← @slaag/core/content/worker: job and event-handler registrations
│                                               (apps/worker only)
│
├── public/                                   ← PUBLISHED INTERFACE (the only import path for other contexts)
│   ├── content-catalogue.ts                  ← ContentCatalogue: resolveScope, sessionBundle, lineage, reportProblem
│   ├── catalogue-contract/                   ← Published language, versioned
│   │   ├── fact-ref.ts                       ← FactRef { factId, effectiveImportance, anchors in scope, links, lineage }
│   │   ├── live-question.ts                  ← LiveQuestion { questionId, version, type, prompt, options, exhibit URL, … }
│   │   ├── rubric-v1.ts                      ← re-exports domain/questions/rubric-v1.ts (defined in the domain)
│   │   ├── question-types.ts                 ← question types, defined once
│   │   ├── effective-importance.ts           ← re-exports domain/facts/importance.ts (defined in the domain)
│   │   └── anchor-preference.ts
│   └── events.ts                             ← events other contexts consume: FactsMerged, FactSplit, BrandContentLicenceChanged
│
├── domain/                                   ← RING 1: pure; no I/O, no framework
│   ├── sources/
│   │   ├── series.ts                         ← series as parents know it (Platinum, Kollig…); no publisher
│   │   ├── source-document.ts                ← type (textbook | standard document), series, language, openness
│   │   ├── textbook.ts                       ← spans editions; main edition
│   │   ├── index-tree.ts                     ← nodes, page ranges, standard mappings, corrections
│   │   ├── upload.ts                         ← Drive file ID + SHA-256 checksum; idempotent on (file ID, checksum) (R25); edition label
│   │   ├── page.ts                           ← identity (source, edition label, page number)
│   │   ├── page-version.ts                   ← pipeline state machine, transcription, quality, provenance
│   │   ├── brand-content-licence.ts
│   │   ├── openness.ts                       ← open | closed
│   │   ├── placement-policy.ts               ← page/anchor → index node; split at mid-page headings
│   │   ├── page-quality-policy.ts
│   │   └── *.test.ts
│   │
│   ├── standards/
│   │   ├── standard.ts                       ← level names, mapping depth, openness; no versions
│   │   ├── standard-node.ts                  ← language-independent; text per language; content items
│   │   ├── standard-node-candidate.ts        ← extraction output; matched to existing nodes for a later language
│   │   └── *.test.ts
│   │
│   ├── ingestion/
│   │   ├── fact-candidate.ts                 ← resolved once: new fact | match accepted | combined | rejected
│   │   ├── reconciliation-proposal.ts        ← new | re-anchor | additional anchor | (+ core change)
│   │   ├── reconciliation-order.ts           ← shortlist: old page anchors → same standard node → key-term trim
│   │   ├── importance-proposal-policy.ts     ← textbook signal → proposed tier + weight
│   │   └── *.test.ts
│   │
│   ├── ai-work/                              ← AI routes, task records, provenance, retries (R18); used by
│   │                                           ingestion, generation and review
│   │   ├── ai-task.ts                        ← durable task identity, target version, route, attempt (R10)
│   │   ├── provenance.ts                     ← provider, model, prompt version, route, cost, attempt
│   │   ├── ai-routing-table.ts               ← task kind → route (provider, model, prompt version) + optional
│   │   │                                       shadow route and rate; set freely by a system administrator (R14)
│   │   ├── retry-policy.ts                   ← free steps auto; transient AI auto; charged bad output manual; pause
│   │   └── *.test.ts
│   │
│   ├── facts/                                ← CORE DOMAIN
│   │   ├── fact.ts                           ← VersionedItem<FactCore> + lineage
│   │   ├── fact-core.ts                      ← canonical statement, paraphrases, type, key terms
│   │   ├── source-anchor.ts                  ← VersionedItem<AnchorContent>; region may span two pages
│   │   ├── fact-link-set.ts                  ← elaborates | part of (position) | related
│   │   ├── exhibit.ts                        ← type, region, linked facts, open alternatives
│   │   ├── lineage-rules.ts                  ← merge/split: anchors and links rewired
│   │   ├── importance.ts                     ← tier + weight + signal
│   │   ├── value-objects/                    ← PageRegion, PositionType, FactType, KeyTerm, Paraphrase,
│   │   │                                       IndexNodeRef, StandardNodeRef, Scope, ExhibitType
│   │   └── *.test.ts
│   │
│   ├── questions/
│   │   ├── question.ts                       ← VersionedItem<QuestionContent>; anchor IDs; basis
│   │   ├── model-answer.ts
│   │   ├── generation-run.ts                 ← fact selection, mode, options, urgency, counts, cost
│   │   ├── fact-selection.ts                 ← ready for questions | approved since | by structure | hand-picked
│   │   ├── generation-defaults-policy.ts     ← counts per tier, types per fact type
│   │   ├── mechanical-rubric.ts              ← derives rubrics for mechanical types
│   │   ├── basis-policy.ts                   ← verbatim only for open sources
│   │   ├── review-batch.ts                   ← per (generation run, source); sampling
│   │   ├── problem-report.ts                 ← open reports from 3 different accounts → hold (R17)
│   │   └── *.test.ts
│   │
│   ├── review/                               ← GENERIC Review & Versioning
│   │   ├── versioned-item.ts                 ← versions, one draft, live version, holds, retirement
│   │   ├── version.ts                        ← Draft → InReview → Approved → Superseded | Rejected
│   │   ├── hold.ts                           ← problem reports | material edit awaiting review
│   │   ├── edit-impact.ts                    ← minor | material
│   │   ├── reviewer-mode.ts                  ← AI review | curator review (per textbook or subject)
│   │   ├── review-policies.ts                ← Gate 1, light review, Gate 2; auto-approval rules
│   │   ├── spot-check.ts                     ← sampled auto-approved items; error rate
│   │   └── *.test.ts
│   │
│   ├── catalogue/
│   │   ├── liveness-rules.ts                 ← fact, anchor, link, question, exhibit liveness
│   │   └── *.test.ts
│   │
│   └── events.ts                             ← all Content domain events (internal + published)
│
├── application/                              ← RING 2: use cases, query services, ports
│   ├── ports/
│   │   ├── content-ai.ts                     ← submit(task, urgency) / collect(); task kinds
│   │   ├── content-ai-tasks/                 ← provider-neutral input and output schema per task kind
│   │   │                                       (moved from the adapter; adapters translate to and from these)
│   │   ├── source-repository.ts              ← fetch(fileId); caller checks the checksum (R25)
│   │   ├── media-store.ts                    ← putPrivate, signedStaffUrl, publish / unpublish, publicUrl (R16)
│   │   ├── repositories.ts                   ← WRITE side: one interface per aggregate (load, save with
│   │   │                                       optimistic version check, nextId); domain types only
│   │   ├── read-models.ts                    ← READ side: one read port per query service, returning flat,
│   │   │                                       screen-shaped rows (e.g. ReviewQueueReads, CoverageReads,
│   │   │                                       PipelineStatusReads, CatalogueReads); no aggregates, no domain
│   │   └── (UnitOfWork, JobQueue, EventPublisher, Clock come from shared/)
│   │
│   ├── use-cases/
│   │   ├── sources/
│   │   │   ├── register-series.ts
│   │   │   ├── register-source-document.ts
│   │   │   ├── set-source-openness.ts
│   │   │   ├── upload-table-of-contents.ts
│   │   │   ├── record-index-proposal.ts
│   │   │   ├── confirm-index-tree.ts
│   │   │   ├── correct-index-tree.ts
│   │   │   ├── map-index-nodes-to-standard.ts
│   │   │   ├── grant-brand-content-licence.ts
│   │   │   └── revoke-brand-content-licence.ts
│   │   ├── standards/
│   │   │   ├── register-standard.ts
│   │   │   ├── upload-standard-document.ts
│   │   │   ├── record-standard-extraction.ts
│   │   │   └── confirm-standard-tree.ts
│   │   ├── intake/
│   │   │   ├── register-upload.ts
│   │   │   ├── render-pages.ts                  ← PDF → one image per page, no page number yet (R8)
│   │   │   ├── claim-page.ts                    ← attaches an image to its page once the number is known (R8)
│   │   │   └── assign-page-number.ts
│   │   ├── reading/
│   │   │   ├── submit-page-reading.ts
│   │   │   ├── record-page-reading.ts        ← quality policy; exhibits recorded
│   │   │   ├── retry-failed-step.ts          ← shows estimated cost for manual retries
│   │   │   ├── pause-source-pipeline.ts
│   │   │   └── resume-source-pipeline.ts
│   │   ├── ai-work/                          ← R18
│   │   │   ├── collect-ai-results.ts            ← saves raw results, then applies each once (R10)
│   │   │   ├── recover-ai-tasks.ts              ← finds lost tickets and unknown outcomes at the provider (R10)
│   │   │   ├── set-ai-route.ts               ← system administrator; no evaluation gate (R14)
│   │   │   ├── set-shadow-route.ts           ← system administrator; challenger route + sample rate (default 0%)
│   │   │   └── record-shadow-result.ts       ← stores a challenger's output beside the champion's; never applied
│   │   ├── placement/
│   │   │   ├── place-pages.ts
│   │   │   └── place-anchor-manually.ts
│   │   ├── extraction/
│   │   │   ├── submit-extraction.ts
│   │   │   ├── record-extraction.ts
│   │   │   ├── propose-matches.ts            ← shortlist + one MatchJudgement per page
│   │   │   ├── recheck-after-placement.ts       ← merge suggestions once a page is placed (R12)
│   │   │   ├── record-match-judgement.ts
│   │   │   └── reextract-pages.ts
│   │   ├── candidates/                       ← Gate 1
│   │   │   ├── approve-candidate-as-new-fact.ts
│   │   │   ├── accept-candidate-match.ts
│   │   │   ├── combine-candidates.ts
│   │   │   ├── edit-candidate.ts
│   │   │   ├── reject-candidate.ts
│   │   │   ├── regenerate-with-feedback.ts   ← herskep met terugvoer (candidate or fact)
│   │   │   └── resolve-orphaned-anchor.ts
│   │   ├── facts/
│   │   │   ├── edit-fact-core.ts
│   │   │   ├── approve-fact-core.ts
│   │   │   ├── merge-facts.ts
│   │   │   ├── split-fact.ts
│   │   │   ├── retire-fact.ts
│   │   │   ├── edit-anchor.ts
│   │   │   ├── approve-anchor.ts
│   │   │   ├── edit-fact-links.ts
│   │   │   └── approve-fact-links.ts
│   │   ├── exhibits/
│   │   │   ├── edit-exhibit.ts
│   │   │   └── upload-exhibit-alternative.ts
│   │   ├── generation/
│   │   │   ├── preview-generation.ts
│   │   │   ├── start-generation-run.ts
│   │   │   ├── record-generated-questions.ts ← validate, model-answer check, rubrics, duplicate check
│   │   │   └── complete-generation-run.ts
│   │   ├── review/                           ← Gate 2, AI review, spot checks, holds
│   │   │   ├── set-reviewer-mode.ts
│   │   │   ├── submit-ai-review.ts
│   │   │   ├── record-ai-review.ts
│   │   │   ├── draw-spot-check-sample.ts
│   │   │   ├── record-spot-check.ts
│   │   │   ├── open-review-batches.ts
│   │   │   ├── review-sampled-question.ts
│   │   │   ├── close-review-batch.ts
│   │   │   ├── review-question.ts
│   │   │   ├── regenerate-question-with-feedback.ts
│   │   │   ├── retire-question.ts
│   │   │   ├── retire-replaced-questions.ts     ← called inside approve and reject (same transaction, R7)
│   │   │   ├── repoint-questions.ts             ← used inside MergeFacts and SplitFact (same transaction, R6)
│   │   │   ├── report-problem.ts
│   │   │   ├── resolve-problem-reports.ts
│   │   │   └── hold-or-release-item.ts
│   │   └── catalogue/
│   │       ├── update-live-catalogue.ts      ← recalculates liveness of an item and its dependants; called inside
│   │       │                                    the transaction of every use case that changes liveness (R4)
│   │       └── rebuild-live-catalogue.ts
│   │
│   └── queries/                              ← back-office read models (no aggregates loaded); each calls
│                                               its read port in ports/read-models.ts
│       ├── pipeline-status.ts
│       ├── review-queue.ts
│       ├── work-queues.ts                    ← page number, unplaced, re-photograph
│       ├── coverage.ts
│       ├── spot-check-error-rate.ts
│       ├── route-performance.ts              ← per task kind and route: spot-check error rate, edit and reject
│       │                                       rates, problem reports, doubt rate, cost; side-by-side samples (R14)
│       ├── generation-run-log.ts
│       ├── item-history.ts
│       ├── traceability.ts
│       ├── brand-content.ts
│       ├── exhibits-needing-alternatives.ts
│       └── catalogue-reads.ts                ← resolveScope, sessionBundle, lineage (used by public/)
│
└── adapters/                                 ← RING 3
    ├── inbound/                              ← framework-free handlers; apps/ wire them in
    │   ├── jobs/
    │   │   ├── collect-ai-results.job.ts
    │   │   ├── recover-ai-tasks.job.ts
    │   │   ├── pipeline-steps.job.ts         ← render, read, extract, match, AI review
    │   │   ├── draw-spot-check-sample.job.ts
    │   │   └── close-review-batch.job.ts
    │   └── event-handlers/
    │       ├── on-index-tree-confirmed.ts    ← PlacePages
    │       └── on-generation-run-completed.ts← OpenReviewBatches
    │
    └── outbound/
        ├── content-ai/                       ← ContentAI, provider-neutral from the start
        │   ├── routing-content-ai.ts         ← implements ContentAI; routes each task kind to its route
        │   │                                   (provider, model, prompt version) from the AI routing table;
        │   │                                   optional shadow route; tickets carry the provider for collect()
        │   │                                   (task schemas live in application/ports/content-ai-tasks/)
        │   ├── pricing.ts                    ← price per model (input, output, cached, batch) → cost in USD
        │   ├── content-ai.contract.test.ts   ← one suite, run against every provider adapter and the fake
        │   ├── anthropic/                    ← one folder per provider, same shape
        │   │   ├── anthropic-content-ai.ts   ← batch vs real time, prompt caching, Anthropic payloads
        │   │   ├── prompts/                  ← versioned prompt files per task kind, tuned for this provider
        │   │   │   ├── page-reading.v1.md
        │   │   │   ├── candidate-extraction.v1.md
        │   │   │   ├── match-judgement.v1.md
        │   │   │   ├── index-proposal.v1.md
        │   │   │   ├── standard-extraction.v1.md
        │   │   │   ├── standard-node-match.v1.md
        │   │   │   ├── question-generation.v1.md
        │   │   │   ├── model-answer-check.v1.md
        │   │   │   ├── duplicate-question-check.v1.md
        │   │   │   ├── ai-review.v1.md
        │   │   │   └── regeneration.v1.md
        │   │   └── translate.ts              ← Anthropic output → task schema → Content draft types (anti-corruption)
        │   └── <provider>/                   ← e.g. openai/, google/: added when a provider is tested;
        │                                       own adapter, prompts/ and translate.ts; no batch API → real time
        ├── google-drive-source-repository.ts
        ├── r2-media-store.ts
        ├── drizzle-repositories/             ← one file per aggregate repository
        │   └── index.ts                      ← contentRepositories(tx): builds Content's repositories on one
        │                                       transaction; the composition root hands it to DrizzleUnitOfWork
        ├── drizzle-queries/                  ← implement ports/read-models.ts (SQL with joins, flat rows)
        └── fakes/                            ← in-memory fakes; same contract suites as the real adapters
```

### Writing and reading, and who imports whom

```
Writing (use cases):
  use case ──load──▶ Facts port (ports/repositories.ts) ◀─implements── DrizzleFacts (drizzle-repositories/) ──▶ @slaag/db tables
     ├──▶ Fact.merge(…)        domain: pure rules, in memory, no notion of storage
     └──save──▶ Facts port

Reading (queries):
  query ──▶ ReviewQueueReads port (ports/read-models.ts) ◀─implements── drizzle-queries/ ──▶ @slaag/db tables
```

- The use case **orchestrates**: load through a repository port → call the domain → save through the port and publish events, in one transaction, opened through the **`UnitOfWork`** port (the Unit of Work pattern: everything one operation changes is committed together or rolled back together). `UnitOfWork.run(work)` hands `work` repositories and an event publisher bound to one database transaction; the Drizzle implementation commits when `work` returns and rolls back if it throws. The domain never calls a port.
- Queries skip the domain: a read port returns screen-shaped rows directly.
- **Imports point inward only.** `drizzle-repositories/` and `drizzle-queries/` import the port interfaces (to implement them) and `@slaag/db`. Nothing in `application/` or `domain/` imports an adapter or `@slaag/db`. Each app's composition root creates the concrete adapters and hands them to the use cases and queries; tests hand in the in-memory fakes.
- **Load only what an edit needs** (R21): a repository loads an item's live version and any open draft, never its whole history; history and traceability queries read old versions. Background work that touches many items runs in **batches of 500** per transaction.
- **One repository per aggregate:** an aggregate is the unit that is loaded, checked and saved as a whole (its invariants hold inside it; its version number guards concurrent edits). Other aggregates are referenced by ID only.

## `packages/db/src/schema/content/`

All of these tables live in the PostgreSQL schema **`content`** (declared once with Drizzle `pgSchema("content")`), so they are written `content.facts`, `content.source_anchors` and so on, with no prefix. The files split the tables by module for readability; they are one schema.

**Relational by default; JSONB in three places.** Fact cores, anchors and links are fully relational: typed columns, `text[]` for paraphrases and key terms, and one row per link so a merge can find every link pointing at a fact and liveness can check both ends. `jsonb` is used only where the shape varies by type, the data is a read-model snapshot, or it is an AI record:
1. **Question bodies:** prompt, options, model answer and rubric (rubric format v1), whose shape differs by question type and which are always read whole.
2. **Catalogue snapshots:** a ready-made `LiveQuestion` per live question, so `sessionBundle` is one indexed read with no joins; rebuildable. Facts are **not** snapshotted: the catalogue keeps one relational row per live anchor (fact, anchor, textbook, pages, index node, position type, tier, weight), indexed by textbook + page and textbook + node, and `resolveScope` computes effective importance per call (design review R3).
3. **AI records:** raw outputs, proposal details and provenance details; fields that are filtered (provider, model, cost, task kind) stay columns.

Each `jsonb` value carries a format version and is validated with Zod in the repository mapper on write and read; a format change is upgraded in the mapper or by a data migration. The outbox and usage-limits tables are in `packages/db/src/schema/system/` (schema `system`); pg-boss manages its own tables in schema `pgboss`.

```
content/
├── sources.ts           ← series, source_documents, textbooks, uploads, pages, page_versions, brand_content_licences
├── index-trees.ts       ← index_trees, index_nodes (tree path stored and indexed, so "this node and everything
│                          under it" is one lookup; R21), index_node_standard_maps
├── standards.ts         ← standards, standard_nodes, standard_node_texts (per language), standard_node_candidates
├── ingestion.ts         ← ai_tasks (Slaag task ID, kind, target, input revision, route, attempt, state, provider ticket;
│                          raw output as jsonb; R10), fact_candidates,
│                          reconciliation_proposals (AI detail as jsonb), pipeline_pauses
├── ai-routing.ts        ← ai_routes (per task kind: route + shadow route and rate), shadow_results
├── facts.ts             ← facts, fact_core_versions (statement; paraphrases and key terms as text[],
│                          key terms indexed for matching), fact_lineage, source_anchors,
│                          anchor_versions (verbatim, region, tier, weight as columns), fact_link_sets,
│                          link_set_versions, fact_links (one row per link; indexed both ends),
│                          exhibits, exhibit_alternatives
├── questions.ts         ← questions, question_versions (body jsonb: prompt, options, model answer,
│                          rubric v1), question_version_facts, question_version_anchors (pinned versions, R5),
│                          question_version_exhibits (each indexed both ways, so "every question using X"
│                          is one lookup; R21), generation_runs (options and counts as jsonb; ≤ 200 facts)
├── review.ts            ← holds, review_batches, spot_checks, problem_reports, transition_log
├── catalogue.ts         ← live catalogue projection: liveness stored; live_anchors (one row per live anchor
│                          with first and last page, indexed by textbook + page range and textbook + node path; R21); LiveQuestion snapshots as jsonb
└── index.ts
migrations/              ← Drizzle Kit SQL, version-controlled (shared folder for all contexts)
```

## `apps/backoffice/src/` (curator and administrator inbound adapters)

Server functions are here rather than in `packages/core` because they are bound to TanStack Start (the app's build turns each into an RPC endpoint). Each one authenticates the staff user, passes the actor to one use case or query, and returns the result; it holds no permission rules of its own. It reaches the use case through `deps.content`, never by importing it:

```ts
// apps/backoffice/src/server/content/facts.functions.ts
export const mergeFactsFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])                                     // authenticate: puts the staff actor on context
  .validator(MergeFactsInput)                                  // input shape (Zod, packages/contracts)
  .handler(async ({ data, context }) =>
    deps.content.mergeFacts({ ...data, actor: context.actor }) // the use case authorises and does the work
  );
```

**Authentication is server-function middleware.** `server/middleware/staff-auth.ts` (TanStack Start `createMiddleware`) resolves the signed-in staff user and role once and puts the actor on the context; every staff server function attaches it. Middleware authenticates; the use case authorises.

**The composition root is server-only.** TanStack Start has no convention for a composition root, so `server/composition.ts` is an ordinary module, kept out of the browser bundle (marked server-only and imported only from server functions and middleware), because it creates database connections and holds provider credentials. It builds `deps` once per server process.

`server/composition.ts` builds `deps` once at startup: the outbound adapters (`DrizzleUnitOfWork` given `contentRepositories`, `RoutingContentAI` holding one adapter per configured provider, R2, Drive, clock), and `deps.content`, Content's use cases and queries bound to those adapters (`createContentApplication(adapters)`, imported from `@slaag/core/content/server`, R19).

```
src/
├── server/composition.ts          ← composition root (server-only): outbound adapters + deps.content
├── server/middleware/staff-auth.ts← authenticates the staff user; actor on the server-function context
├── server/content/                ← server functions: one thin call per use case or query
│   ├── sources.functions.ts       ← series, textbooks, openness, index tree, standard mapping
│   ├── standards.functions.ts
│   ├── uploads.functions.ts
│   ├── pipeline.functions.ts      ← status, retries, pause/resume, work queues
│   ├── review.functions.ts        ← candidate, anchor, link, question, AI-doubt and spot-check queues
│   ├── facts.functions.ts
│   ├── exhibits.functions.ts
│   ├── generation.functions.ts
│   ├── licensing.functions.ts     ← brand licences (the use case allows system administrators only)
│   ├── ai-routing.functions.ts    ← routes, shadow routes, provider comparison (system administrators)
│   └── reports.functions.ts       ← coverage, error rate, run log, history, traceability
└── routes/content/                ← UI (TanStack Start + Mantine)
    ├── sources/                   ← series list and editor; textbook list (filter by series), detail,
    │                                index tree editor, standard mapping
    ├── standards/                 ← list, tree confirmation side by side with the PDF
    ├── uploads/                   ← upload form (edition label), pipeline status
    ├── review/                    ← side-by-side page image and candidate/anchor/question review
    ├── facts/                     ← fact detail: versions, anchors, links, exhibits, lineage
    ├── exhibits/                  ← exhibits needing open alternatives; upload alternative
    ├── generation/                ← selection preview, run, run log
    ├── licensing/                 ← brand content licences
    ├── ai-routing/                ← route per task kind, shadow route and rate, provider comparison
    └── reports/                   ← coverage, spot-check error rate
```


**Later: support and assurance.** When the back office supports customers (for example helping a parent recover their login), it grows beside Content: `server/support/` and `routes/support/`, calling `deps.identity` and `deps.account`, which the composition root adds with `createIdentityApplication(adapters)` and `createAccountApplication(adapters)`. The use cases live in those contexts and authorise a future staff role (for example *support agent*); every support action is audited (who, when, why), staff never see passwords, and acting as a customer is avoided or tightly limited.

## `apps/worker/src/`

```
src/
├── main.ts              ← starts the job service and the outbox relay; calls each context's register()
├── composition.ts       ← composition root (shared by all contexts in this process): the same
│                          createContentApplication(adapters) as the back office, plus the other contexts'
├── content/
│   └── register.ts      ← imports @slaag/core/content/worker and wires its jobs and event handlers to the queue
│                          and outbox (never Content's internal folders, R19)
├── prep/
│   └── register.ts      ← Prep's jobs and handlers (same pattern)
└── …/register.ts        ← one folder per context that has background work
```
One folder per context, matching `apps/backoffice/src/server/content/`: a context's background wiring is found in one place, and adding or removing a context touches only its folder and one line in `main.ts`.

## `packages/core/src/shared/` (used by every context)

The ports every context needs, and their adapters. They are not Content's, but Content's use cases depend on them, and each app's composition root creates the adapters once and hands them to every context.

```
shared/
├── ports/
│   ├── unit-of-work.ts          ← UnitOfWork<R>.run(work): one context's repositories R + EventPublisher + JobQueue
│   │                              bound to one transaction (context-scoped, R20)
│   ├── event-publisher.ts       ← publish(events): written to the outbox inside the current transaction
│   ├── job-queue.ts             ← enqueue / schedule, with a de-duplication key
│   └── clock.ts                 ← now()
├── kernel/                      ← IDs, Result types, Actor (user or SYSTEM), money, dates
└── adapters/
    ├── drizzle-unit-of-work.ts  ← opens a Drizzle transaction; builds each context's repositories on it;
    │                              commits only when work returns Ok; rolls back on an error Result or a throw (R20)
    ├── outbox-event-publisher.ts← inserts events into the outbox table in the same transaction
    ├── outbox-relay.ts          ← (worker) reads committed outbox rows and dispatches them to event handlers;
    │                              at-least-once, so handlers are idempotent
    ├── pg-boss-job-queue.ts     ← JobQueue on pg-boss (same PostgreSQL)
    ├── system-clock.ts          ← Clock on the real time
    └── fakes/                   ← in-memory UnitOfWork (no real transaction), recording EventPublisher,
                                   JobQueue and a fixed Clock for tests; same contract suites as the real ones
```

`DrizzleUnitOfWork` needs each context's repository classes to build them on the transaction. It receives them from the composition root rather than importing the contexts, so `shared/` still depends on no context. **Each context gets its own instance** (`new DrizzleUnitOfWork(contentRepositories)` for Content, `new DrizzleUnitOfWork(prepRepositories)` for Prep), so a Content use case can never reach another context's repositories (design review R20).

**Transaction rules (design review R20):**
- **Only success commits.** An error `Result` rolls back exactly like a throw.
- **Follow-up jobs and events are written in the same transaction** as the change: events through the outbox publisher, jobs through the pg-boss queue on the same connection. Both commit or neither does.
- **No outside calls inside a transaction.** Media is uploaded to R2 *before* the transaction, which then stores the reference (an orphaned upload is removed by cleanup). AI submissions, CDN purges and emails run *after* commit, as jobs (R10, R16).
- **Tests on real PostgreSQL:** inject a failure after the first write and another just before the outbox insert; nothing may be saved. The in-memory fake has no real transaction, so it is not used for these tests. The outbox table lives in the `system` schema (`packages/db/src/schema/system/`); pg-boss's tables in `pgboss`.

## `packages/core/src/usage-limits/` (generic module, for reference)

Its tables (counters, overrides, flags) live in the `system` schema.

```
usage-limits/
├── index.ts                    ← consume, status, clearFlag, setOverride
├── domain/limit-definition.ts  ← key, subject type, window, default, action on breach
├── domain/usage-counter.ts     ← conditional increment (no-race invariant 15)
├── application/…               ← use cases + ports
└── adapters/…                  ← Drizzle counters; UsageLimitReached → outbox
```
Prep's `Marking` calls `usage-limits` before each model call; Content does not use it yet.

## First build step: the vertical slice

Agreed 2026-12-10 (Content design review, code structure). Before the full back office is built, one thin path proves the structure end to end on the real database and job queue:

1. A back-office server function authenticates a curator and calls `ApproveCandidateAsNewFact` through `deps.content`.
2. The use case authorises, loads the candidate at the expected version and calls the domain transition.
3. Content's Unit of Work saves the candidate resolution, the fact, its anchor, the outbox event **and the live-catalogue update** in one transaction (R4, R20).
4. Prep calls `resolveScope` through `@slaag/core/content` for a brand that holds the licence and finds the new fact; a brand without the licence does not (R15).

Tests on this path: a double-clicked approval (applied once), two curators editing the same candidate at once (one wins, the other is told), and CI rejecting a deliberately forbidden import across each boundary (R19).

**Each app gets only what it uses:** the parent and child web app gets the published catalogue and `reportProblem`; the back office gets the staff use cases and queries; the worker gets the job registrations from `@slaag/core/content/worker`.
