# Slaag — Technology Stack

<!-- Written by the tech-stack-interview skill. This is the single source for Slaag's technology
     choices, preferences and decision records. Facets with status `pending` are still to be decided. -->

**Status:** complete (two research items open)
**Last updated:** 2026-11-16
**Inputs:** [PRD.md](PRD.md) (revised 2026-11-16); the user's stack selection, preferences and principles (2026-11-16)

This is the "separate architecture document" referenced in the PRD's Constraints and Technical Context. It holds three things that would otherwise live in separate files:

- the user's **technology preferences and principles**, which guided every choice;
- the **decisions**, one section per facet: choice, reasons, alternatives rejected, consequences;
- the **decision records** for choices that are hard to reverse, marked **◆** in the summary. Their sections carry the full context, rejected alternatives and consequences. To change one, add a dated "Superseded" note to the section rather than rewriting it.

## Driving constraints

| # | Constraint | Source |
|---|---|---|
| K1 | Closed pilot January 2027, production launch February 2027 (~7 weeks from 2026-11-16) | PRD § Constraints → Delivery |
| K2 | Learner data hosted in the EU with a GDPR-governed provider (decided 2026-11-16; PRD amended 2026-11-16 to allow international hosting); POPIA s72 cross-border transfer (DPA + privacy notice); parent consent for children's data recorded | PRD § Constraints; *Hosting → Provider & region* |
| K3 | Responsive web app (also serves iPhone/iPad users) + native Android app on Google Play, same features; no iOS app | PRD § Constraints, Technical Context |
| K4 | Runs on 2 GB RAM Android phones; a 15-min session uses < 5 MB data | PRD § Constraints |
| K5 | Parents: Google or email+password only, automatic linking on a matching verified email; children: no login of their own in year 1, parent-issued one-time code/QR (15 min, single use) registering a revocable linked device as the child's sign-in method | PRD AC-A1…A11 |
| K6 | PayFast onsite checkout + recurring billing, web-only checkout, webhook-driven lifecycle; Android shows no prices | PRD § Accounts & billing |
| K7 | Multi-brand: brand = configuration record; one Android app per brand from one codebase; per-brand domains, OAuth clients, push, email domains, PayFast merchants; shared parent identity across brands | PRD § Multi-brand |
| K8 | Language-driven everywhere (web, Android, email, push, landing pages); Afrikaans now, English behind a flag | PRD § Language, AC-X |
| K9 | AI pipeline: reading Afrikaans phone-photo PDFs (no text layer), fact extraction/paraphrase, question generation with rubrics; cost-capped two-step grader marking correct/partial/incorrect | PRD § Content, Engine, AC-E8–E12 |
| K10 | Push to Android (parents, children), email to parents, in-app reminders on web | PRD § Constraints |
| K11 | Web-only content back office with versioning and review queues | PRD § Content |
| K12 | Engine: knowledge tracing, spaced repetition, pluggable strategy layer; scheduled work (missed sessions, digests) | PRD § Engine, Oversight |

## Technology preferences and principles

The user's standing preferences for Slaag (2026-11-16). The decisions below start from these; where a decision differs from a recommendation, its section says so.

**Preferred stack**
- **Languages:** TypeScript for web and backend (unified full stack); Kotlin for Android (native — not React Native, Flutter or Rust).
- **Web + backend:** TanStack Start (React + TypeScript), Server Routes for REST APIs and Server Functions for in-app calls; business logic in shared TypeScript services independent of the framework.
- **Validation & contracts:** Zod throughout, with TypeScript types inferred from Zod; OpenAPI generated from Zod (`@asteasolutions/zod-to-openapi`).
- **Auth:** Better Auth (Google OAuth + email/password, automatic account linking on a matching verified email).
- **Data:** PostgreSQL; Drizzle ORM; Drizzle Kit with version-controlled SQL migrations.
- **Android:** Jetpack Compose; MVVM + Repository; Retrofit + OkHttp; OpenAPI Generator → Kotlin client and DTOs.
- **Hosting:** Hetzner Cloud; start on CX33 (4 vCPU, 8 GB), resize to CX43 (8 vCPU, 16 GB) for exam periods; web, backend, Better Auth and PostgreSQL on one VPS until separation is justified; Docker; deployment tool undecided (Coolify was proposed).
- **Delivery:** GitHub; GitHub Actions; GitHub Container Registry.

**Principles**
- Native Android in Kotlin.
- Low infrastructure cost over hyperscaler ecosystems.
- Portability: standard Docker images, minimal provider lock-in.
- Development productivity: unified TypeScript full-stack development.
- API-first: shared, versioned REST contracts for web and Android.
- Type safety: Zod for runtime validation and schema-driven contracts.
- Automation: AI-assisted development and automated CI/CD pipelines.
- Elasticity: cheap vertical scaling before load balancing or Kubernetes.
- Application UX: responsive web, fast question transitions, asynchronous answer synchronisation.

## Summary

◆ = hard to reverse; its section is the decision record.

| Layer | Facet | Choice | Status |
|---|---|---|---|
| Foundations | Primary languages ◆ | TypeScript (web + backend), Kotlin (Android) | decided |
| Foundations | Architecture style | Modular monolith; shared TypeScript business services independent of framework | decided |
| Foundations | Code-sharing across clients | API contract only (OpenAPI → generated Kotlin client) | decided |
| Foundations | Repository layout | One monorepo, pnpm workspaces (apps/web, apps/backoffice, packages/core, packages/db, packages/contracts, packages/i18n, packages/brands, android/) | decided |
| Backend | Runtime & framework ◆ | TanStack Start (≥ 1.0) Server Routes (REST) + Server Functions | decided |
| Backend | Background jobs & scheduling | pg-boss (12.x) behind a shared job-service abstraction; separate worker container from the same codebase | decided |
| Backend | Webhook intake (PayFast ITN) | Verify → store in webhook_events inbox (idempotent) → 200 → pg-boss job applies state | decided |
| Backend | Configuration, feature flags, brand resolution | Postgres tables (brands, settings, flags; Zod-validated, back-office editable) + runtime secrets (env); brand from Host header / Android app ID | decided |
| Data | Primary database ◆ | PostgreSQL 18 | decided |
| Data | Data access & migrations ◆ | Drizzle ORM; Drizzle Kit, version-controlled SQL | decided |
| Data | Source document repository | Google Drive (Shared Drive) for ingested source documents; back office reads via Drive API | decided |
| Data | User-facing images & content files | Cloudflare R2 + Cloudflare CDN | decided |
| Data | Backups | Continuous WAL archiving / PITR (WAL-G or pgBackRest) to Cloudflare R2 + scheduled pg_dump + Hetzner daily server backups; restore drill before pilot | decided |
| Engine | Answer evaluation (grader) ◆ | AnswerEvaluationService: Claude Haiku 5.5 judges each rubric key point; Claude Sonnet 5.5 re-judges when a required point is uncertain; code decides the Verdict | decided (Afrikaans accuracy: research) |
| API | Style: mobile BFF ◆ | `/api/mobile/v1/*` REST (Server Routes) for Android; Server Functions for web; both transport adapters over shared services | decided |
| API | Versioning ◆ | Contract version (v1, v2) separate from app version; compile-time default, server config may select among versions the build supports; fixed trusted origins | decided |
| API | Minimum supported app version | Server-driven minSupportedVersionCode (block + Play in-app update) and recommendedVersionCode (nudge) | decided |
| API | Validation, types and contract | Zod throughout; OpenAPI for `/api/mobile/*` only via @asteasolutions/zod-to-openapi (v8+, Zod v4); OpenAPI Generator → Kotlin client + DTOs | decided |
| Identity | Auth library & parent sign-in ◆ | Better Auth, self-hosted; Google OAuth + email/password, automatic account linking on a matching verified email | decided |
| Identity | Child device linking ◆ | Separate linked-device module (hashed one-time codes, rate-limited redemption, non-exportable device key pair as the child's sign-in method, parent revokes) | decided |
| Identity | Android session model | Credential Manager → Google ID token → Better Auth ID-token sign-in; email/password via mobile API; bearer token stored encrypted (Android Keystore key) | decided |
| Identity | Cross-brand parent sign-in | One shared identity; a separate sign-in per brand domain (one sign-in-provider instance per brand over the same tables); no single sign-on for now | decided |
| Web | Framework ◆ | TanStack Start (React + TypeScript) | decided |
| Web | UI components & styling | Mantine 9 (React 19.2+); per-brand theme from the brand record | decided |
| Web | Data fetching & forms | TanStack Query + TanStack Form (Zod validators) | decided |
| Web | Internationalisation | Paraglide JS (compiled, typed messages; TanStack Start middleware + router rewrite) | decided |
| Web | Offline behaviour | Prefetch session questions in memory + retried answer posts; no service worker | decided |
| Web | Landing pages | Inside TanStack Start: prerendered/SSR routes, Paraglide language paths, marketing-campaign and partner landing pages from Marketing's landing-link records | decided |
| Web | In-app reminders | Server returns due reminders on app open; shown as in-app notices (no web push) | decided (default) |
| Android | Language, UI toolkit, architecture ◆ | Kotlin; Jetpack Compose; MVVM + Repository; Retrofit + OkHttp | decided |
| Android | SDK levels & low-RAM targets | minSdk 26, targetSdk 36, compileSdk 37; baseline profiles; tested on a real 2 GB device | decided |
| Android | Dependency injection | Hilt | decided |
| Android | Local storage & async answer sync | Room (prefetched questions + answer outbox) + WorkManager sync; DataStore for settings | decided |
| Android | Push | FCM HTTP v1 sent by the worker from Notifications' own queue; one Firebase project per brand; localized server-side templates | decided |
| Android | Per-brand build flavors | `brand` product flavor dimension × debug/release | decided |
| Android | QR scanning | Google code scanner (Play Services, no camera permission) + manual code entry | decided |
| Android | Crash reporting & performance | Sentry (EU region), shared with web and backend | decided |
| Android | Distribution | Gradle Play Publisher from GitHub Actions: internal → closed testing (pilot) → production staged rollout; Play App Signing | decided |
| Shared | Translation source of truth | Paraglide/inlang message JSON in `packages/i18n`; build step generates Android strings.xml; emails/push use the same messages | decided |
| Shared | Design tokens & brand theming | `packages/brands/<brand>.json` → generated Compose theme per flavor + seeded brand record driving the Mantine theme | decided |
| Integrations | AI: page reading ◆ | Claude Sonnet 5.5 (`claude-sonnet-5-5`), one rendered page image per request with the source language and a per-series textbook profile (changed 2026-12-14 from PDFs sent directly); Batch API for production runs, real-time for urgent ingestion | decided |
| Integrations | AI: content pipeline ◆ | Candidate extraction: Claude Sonnet 5.5 (`claude-sonnet-5-5`), semantic analysis once per unit; question generation: Claude Opus 5.5 (`claude-opus-5-5`); Batch API, real-time for curator-initiated runs | decided |
| Integrations | AI: content providers | Multi-provider behind one `ContentAI` routing adapter; route per task kind (provider, model, prompt version) switched freely by a system administrator and judged by people from production signals (no evaluation gate, 2026-12-10); optional side-by-side samples from a second route. Anthropic is the initial route for every task; other providers are added as needed, each first added to the processor list | decided |
| Integrations | AI: grader | Claude Haiku 5.5 (`claude-haiku-5-5`) primary, Claude Sonnet 5.5 (`claude-sonnet-5-5`) escalation, real-time | decided |
| Integrations | Transactional email | Amazon SES (EU region), with **Amazon SNS** (same region) bringing back its delivery reports + React Email templates, rendered and sent by the worker from Notifications' own queue; per-brand verified domains | decided |
| Integrations | Payments | PayFast (fixed by PRD) | decided |
| Back office | Approach | Separate TanStack Start + Mantine app `apps/backoffice` on its own subdomain; staff sign-in with the same methods as parents (Google or email/password), allowed only by invitation-based staff permissions | decided |
| Hosting | Provider & region ◆ | Hetzner Cloud, EU (Germany; Helsinki fallback) | decided |
| Hosting | Server size, topology, containers | CX33 → CX43 at peaks (manual resize); everything on one VPS; Docker | decided |
| Hosting | Deployment and server-management tool | — (Coolify was proposed; reopened 2026-12-19) | pending |
| Hosting | Environments | Production: Hetzner VPS. Staging: on-prem Proxmox Docker VM managed by the deployment tool, behind the existing k3s Traefik; synthetic data only | decided |
| Hosting | Edge & DNS | Cloudflare DNS + Free-plan proxy; VPS firewall accepts web traffic from Cloudflare only; app-level rate limits remain primary | decided |
| Hosting | Secrets | Runtime secrets as encrypted environment variables (mechanism follows the deployment tool) + GitHub Actions secrets | partly decided |
| Delivery | Source control, CI/CD, registry | GitHub; GitHub Actions; GHCR | decided |
| Delivery | Release strategy & code quality tooling | Trunk-based; tag promotes the staging image to production; expand/contract migrations; Biome (TS), ktlint + detekt (Kotlin), Renovate | decided |
| Quality | Testing tools | Vitest + Testcontainers Postgres; OpenAPI contract tests; Playwright; Android JUnit + Turbine + Compose UI tests + Maestro | decided |
| Operations | Error tracking | Sentry (EU region) for Android, web and backend | decided |
| Operations | Logging, metrics, uptime | Better Stack (EU): pino JSON logs, external uptime checks, pg-boss job heartbeats, phone/SMS alerts | decided |
| Analytics | Product & behaviour analytics | Server-side product events in Postgres only (no analytics SDK); per-device support timeline and stale-outbox alert in the back office | decided |

## Decisions

### Foundations

#### Primary languages ◆
- **Choice:** TypeScript for web and backend; Kotlin for Android.
- **Category:** New
- **Why:** User principles: unified TypeScript full stack for productivity; native Android in Kotlin.
- **Preference:** matched
- **Alternatives rejected:** React Native / Flutter / Rust for Android — user prefers native Kotlin, and native suits 2 GB phones (K4); a Kotlin backend shared with Android — splits the stack and loses the unified TypeScript web and backend.
- **Status:** decided

#### Architecture style
- **Choice:** Modular monolith. Business logic lives in shared TypeScript services (`packages/core`) that don't depend on TanStack Start, called from Server Functions (web), Server Routes (REST for Android) and the pg-boss worker.
- **Category:** New
- **Why:** One codebase and one deployable fits K1 and a single VPS; framework-independent services keep the engine testable and let the HTTP layer change without rewriting logic.
- **Preference:** matched
- **Consequence:** keeping business logic out of route and Server Function handlers is a discipline code review must enforce — it is what makes the mobile BFF's transport adapters possible.
- **Status:** decided

#### Code-sharing across clients
- **Choice:** Share only the API contract: OpenAPI generated from Zod, Kotlin client generated from OpenAPI.
- **Category:** New
- **Why:** Keeps Android fully native; the contract is the single source of truth for both clients.
- **Alternatives rejected:** Kotlin Multiplatform shared logic — the shared logic lives in TypeScript services on the server, and the client stays thin.
- **Status:** decided

#### Repository layout
- **Choice:** One monorepo with pnpm workspaces: `apps/web` (TanStack Start: UI, Server Routes, Server Functions), `apps/backoffice`, `packages/core` (framework-free business services), `packages/db` (Drizzle schema and migrations), `packages/contracts` (Zod schemas → `openapi.json`), `packages/i18n`, `packages/brands`, `android/` (Gradle project with the generated Kotlin client), `docs/`. GitHub Actions workflows use path filters.
- **Category:** New
- **Why:** A contract change, its generated Kotlin client and both clients' updates land in one commit and one PR; AI-assisted development sees the whole system.
- **Alternatives rejected:** two repos (TypeScript + Android) — contract changes span two PRs and a published artifact; Turborepo on top — extra tooling not needed for a handful of packages (can be added later).
- **Status:** decided

### Backend

#### Runtime & framework ◆
- **Choice:** One TanStack Start (≥ 1.0, React + TypeScript) application on Node for the web app and backend: UI routes for parents, children and landing pages; Server Functions for web-only calls; Server Routes for the versioned mobile REST API and inbound webhooks. The back office is a second TanStack Start app in the same monorepo.
- **Category:** New
- **Why:** Unified TypeScript full stack (user principle). TanStack Start's docs recommend Server Routes for endpoints called from outside the app and Server Functions for in-app calls, which matches the web/Android split. Server Functions remove most of the boilerplate between web UI and backend.
- **Preference:** matched
- **Alternatives rejected:** a separate backend framework (NestJS, Fastify, Hono) plus a React SPA — two deployables and two routing/validation setups for one small team; Next.js — user's choice of TanStack Start (type-safe routing, first-class TanStack Query, Server Routes suit the mobile API).
- **Facts checked:** TanStack Start 1.0 declared stable (Appwrite dates it 2026-10-13); 1.0 requires Vite 8 and renames `.inputValidator()` to `.validator()` — checked 2026-11-16.
- **Consequences:** freshly stable — many examples still target the release candidate, so pin versions and follow the 1.0 migration notes. Node ≥ 22.12 required (pg-boss 12); use the current Node LTS.
- **Status:** decided

#### Background jobs & scheduling
- **Choice:** pg-boss as the queue and scheduler, used only through a shared job-service abstraction in `packages/core` (enqueue, schedule, handle) so the implementation stays replaceable. Jobs run in a separate worker container built from the same TypeScript codebase and deployed alongside the web container.
- **Category:** New
- **Why:** Postgres-backed, so no extra service on the single VPS (cost, simplicity) and jobs can be enqueued in the same transaction as the data that triggers them (e.g. PayFast webhook → subscription change → email job). Covers K12 scheduled work (missed sessions, digests) and K9 pipeline steps (page reading, extraction, question generation). A separate worker keeps long AI jobs away from request handling.
- **Preference:** specified by the user (abstraction and separate worker container)
- **Alternatives rejected:** BullMQ + Redis — another stateful container to run, back up and monitor; Graphile Worker — comparable, smaller ecosystem in Drizzle-based stacks.
- **Facts checked:** pg-boss 12.x is current (12.26.x as of July 2026) and requires Node ≥ 22.12; PostgreSQL 18 is the current stable major — checked 2026-11-16.
- **Status:** decided

#### Webhook intake (PayFast ITN)
- **Choice:** A Server Route receives each ITN and verifies it: signature over the fields in the order received plus the passphrase, source host, and PayFast's server-to-server validation call (`VALID` required for `COMPLETE`; a `CANCELLED` ITN answers `INVALID` there, so it is confirmed with the Subscriptions API `fetch` instead). It stores the raw event in a `webhook_events` inbox table keyed by (`pf_payment_id`, `payment_status`) and returns 200 quickly. A pg-boss job then applies the event to the billing account and subscriptions. Failed collections and pauses are detected by a scheduled **collection check** (`fetch` per subscription after each billing date), not by ITNs (sandbox spike, 2026-12-01).
- **Category:** Build
- **Why:** PayFast can notify on every failed collection attempt (K6); the inbox makes processing idempotent, replayable and auditable, and keeps the response fast so PayFast doesn't retry.
- **Alternatives rejected:** inline processing — failures trigger PayFast retries and leave no record to replay.
- **Status:** decided

#### Configuration, feature flags and brand resolution
- **Choice:** Brands and settings (language flags such as English on/off, LLM cost caps, grader confidence threshold, strategy cut-offs, importance defaults) are typed, Zod-validated Postgres rows, editable in the back office. Secrets (PayFast keys, OAuth client secrets per brand, API keys) are runtime environment variables and referenced by name from the brand row. Each request resolves its brand from the Host header (web) or the Android app ID.
- **Category:** Build
- **Why:** K7 says a brand is a configuration record; pilot tuning (cut-offs, caps, thresholds) must not need a deploy; no extra processor under POPIA.
- **Alternatives rejected:** config files in the repo — every tuning change needs a deploy; a hosted flag service — more than year 1 needs and another data processor.
- **Status:** decided

### Data

#### Primary database ◆
- **Choice:** PostgreSQL 18 as the only operational database: application data, Better Auth tables, pg-boss queues, configuration and brand records, product events and webhook inboxes.
- **Category:** New
- **Why:** The data is strongly relational with integrity rules — families, parents, children, linked devices, brands, one subscription per family per brand, billing events, source documents, facts with typed links, questions, rubrics, assessments, mastery per fact, engine outcomes. Billing state must stay consistent with the jobs it triggers.
- **Preference:** matched
- **Alternatives rejected:** a document database (MongoDB, Firestore) — the data is relational; a separate queue (Redis) or analytics store — Postgres covers jobs and events at this scale, with one system to back up.
- **Consequences:** one stateful service to operate and back up; it is also the single point of failure until separated "only when justified". Heavy reporting queries could compete with live sessions — run them off-peak, or add a read replica when needed.
- **Status:** decided

#### Data access & migrations ◆
- **Choice:** Drizzle ORM; Drizzle Kit producing version-controlled SQL migrations, reviewed in PRs.
- **Category:** New
- **Why:** Type-safe and close to SQL; schemas can feed Zod (drizzle-zod).
- **Preference:** matched
- **Alternatives rejected:** Prisma — further from SQL, heavier runtime.
- **Consequence:** migrations follow expand/contract so older Android releases keep working within a mobile API version.
- **Schemas:** one PostgreSQL schema per bounded context (`content`, `prep`, `account`, `identity`, …), plus `system` (outbox, usage limits and other cross-cutting technical tables) and `pgboss` (pg-boss's `schema` option); tables declared with Drizzle `pgSchema`, so names are schema-qualified with no prefixes; Better Auth's tables are defined in the `identity` schema. **Relational by default:** `jsonb` only for question bodies (varying by type), read-model snapshots and AI records, validated with Zod (drizzle-zod) in the repository mapper. One database user for the app today; a role per context is created for later database-level enforcement ([ARCHITECTURE.md › Data & Consistency Decisions](logical-design/ARCHITECTURE.md#data--consistency-decisions)).
- **Status:** decided

#### Source document repository
- **Choice:** Google Drive (a Shared Drive owned by Slaag Group) holds ingested source documents such as textbook photo-PDFs. The back office reads them through the Drive API with a service account.
- **Category:** Integrate
- **Why:** User choice. Source PDFs are copyrighted textbook content, not learner data.
- **Preference:** specified by the user
- **Notes:** use a Shared Drive (not a personal My Drive) so files outlive staff accounts; give the service account read access to the ingestion folder only; Google Drive is the **only store of original PDFs**; Slaag keeps no copy. Slaag records each file's ID and checksum. Drive's revision history is **never** relied on (it expires old versions): a registered PDF is never overwritten or deleted, a correction is uploaded as a new file, and a checksum mismatch is flagged for a curator (Content design review R25, 2026-12-10).
- **Status:** decided

#### User-facing images & content files
- **Choice:** Cloudflare R2 (S3-compatible API) for images and content files the apps display (open exhibits such as diagram-labelling images, mascots, brand assets), delivered through the Cloudflare CDN. Textbook page photos, uploads and crops from closed sources are kept in a separate **private** bucket that is never on the CDN; staff open them through short-lived signed links (about 10 minutes) issued after a role check (Content design review R16, 2026-12-10).
- **Category:** Buy
- **Why:** No egress fees; CDN edge locations in South Africa give children fast image loads despite the EU-hosted backend; caching helps the < 5 MB per session budget (K4).
- **Preference:** specified by the user
- **Notes:** access through the S3 SDK behind a storage abstraction; content-hashed file names so CDN caches never serve stale images; when an open exhibit is hidden, retired or its source becomes closed, its file is deleted from the public bucket and purged from the CDN; consider an EU jurisdiction bucket. Images hold textbook content, not learner data.
- **Status:** decided

#### Backups
- **Choice:** Continuous WAL archiving with point-in-time recovery (WAL-G or pgBackRest; tool chosen at setup) to Cloudflare R2 — a different provider from the server, so one object-storage service covers backups and content; scheduled `pg_dump` as a second, simpler copy; Hetzner daily server backups. Point-in-time recovery window **35 days**. A restore drill runs before the January 2027 pilot and is repeated each term; it also checks that an older upload, one of its approved questions and its images still open, and that the live catalogue rebuilds (Content design review R25). Generated images in R2 have no separate backup: they can be generated again from the original PDFs in Google Drive.
- **Category:** Build
- **Why:** PostgreSQL on one VPS is the only copy of all data, including billing webhooks and children's answers; PITR limits loss to minutes. A different provider protects against a provider- or site-level failure.
- **Alternatives rejected:** daily dumps + snapshots only — up to a day of answers and billing events could be lost; Hetzner Object Storage as the target — an extra object-storage service and same provider as the server.
- **Status:** decided

### Engine

#### Answer evaluation (grader) ◆
- **Context:** written answers are graded instantly against curator-approved model answers and rubrics and marked correct, partial or incorrect (AC-E8). The grader must tolerate Afrikaans spelling slips, agree with curators ≥ 90% of the time (AC-E9), and respect a per-session cost cap (AC-E11). Revised 2026-11-23: the evaluator judges **each key point** of the rubric and code decides the Verdict (ARCHITECTURE.md › Content: rubric format).
- **Choice:** An `AnswerEvaluationService` abstraction in `packages/core`, behind Prep's `AnswerEvaluator` port:
  1. **Primary:** Claude Haiku 5.5 (`claude-haiku-5-5`), real-time, judges each key point of the rubric as met / missed / uncertain, flags known misconceptions, and reports a confidence.
  2. **Escalation:** when a **required** key point comes back uncertain, or confidence is below a configurable threshold, Claude Sonnet 5.5 (`claude-sonnet-5-5`) re-judges **only the uncertain key points**. The trigger is not narrowed until the grader spike and pilot give a quality baseline. The per-session cost cap applies; once reached, the answer is marked "close".
  3. **Prompt caching:** fixed grading instructions first with a cache breakpoint, then question + model answer + rubric, then the child's answer. Cache reads are billed at ~0.1× the input price on Haiku 5.5 and 0.05× on Sonnet 5.5; the minimum cacheable prefix is 512 tokens on both, so the fixed instructions must be at least that long to cache.
  4. **Daily limit per child:** at most 300 written answers per child per day go to a model (ARCHITECTURE.md › Usage limits); past it, the child's sessions stop for the rest of the day and a system administrator is alerted.
  Mechanical question types (including fill-in-the-blank) are marked by code only, never by a model. The threshold, cost cap and evaluator per language are configuration rows, not code.
- **Category:** Integrate
- **Why:** judgements per key point give feedback to the child ("you forgot …"), let moderators see exactly where the grader disagreed (AC-E9), and let verdicts be recalculated when rubric thresholds change without asking the model again. One vendor and one DPA for all model work.
- **Preference:** specified by the user (2026-11-23)
- **Alternatives rejected:** TypeSafe AI **Jev** as primary (decided 2026-11-16, replaced 2026-11-23) — cheapest per answer (~$0.04 per million input tokens, output free) with calibrated probabilities, but it classifies the **whole answer** and gives no judgement per key point; a second vendor and DPA. Embedding similarity (pgvector) + pg_trgm, then an LLM — similarity scores are not calibrated confidence, and thresholds on raw cosine similarity are brittle across question types.
- **Facts checked (2026-11-16, Claude API reference cached 2026-11-03):** Haiku 5.5 $0.10 / $0.50 and Sonnet 5.5 $2 / $10 per million tokens input / output, so escalation costs about 20× a primary judgement. Roughly 1,000 tokens in and 200 out per written answer: ~$0.0002 on Haiku, ~$0.004 on Sonnet.
- **Research:**
  - **To learn:** does Haiku 5.5 reach ≥ 90% Verdict agreement with Afrikaans-speaking moderators (AC-E9), and how well does it agree **per key point**, including children's spelling slips? How often does escalation to Sonnet happen, and what cost cap does that imply?
  - **How:** moderators label 300–500 real-style Grade 4–7 Afrikaans answers per key point; run Haiku and Sonnet; measure Verdict and key-point agreement and escalation rate per question type.
  - **Decide by:** before the January 2027 pilot (the pilot validates AC-E9 at scale).
  - **If it fails:** Sonnet 5.5 becomes primary for Afrikaans behind the same abstraction, with the cost cap retuned.
- **POPIA:** children's answer text goes to a US processor — sign Anthropic's DPA, request zero retention, and send no names or identifiers: only question, model answer, rubric and answer text.
- **Consequences:** no pgvector or embeddings needed for grading. Every written answer is a primary model call (the burst estimate in ARCHITECTURE.md › Back-of-envelope sizing applies). The grader spike measures key-point agreement, not only Verdicts.
- **Status:** decided (Afrikaans accuracy: research)

### API & contract

#### Style: mobile BFF inside TanStack Start ◆
- **Context:** two clients (K3): a web app that always runs the latest code, and a native Android app whose installed releases stay in use for months. The engine and content will change often during the pilot and after launch, and those changes must not need an Android release.
- **Choice:** A lightweight API gateway / backend-for-frontend inside TanStack Start:
  - **Android** calls a versioned REST contract at `/api/mobile/v1/*` (Server Routes). This is the contract described in OpenAPI and used to generate the Kotlin client.
  - **Web** calls Server Functions directly; it has no public REST contract.
  - Server Routes and Server Functions are **transport adapters only** — both call the same shared business services; neither contains business logic.
  - The **Android app is a thin native presentation layer**; business logic, educational content and configurable behaviour live on the backend.
- **Category:** New
- **Why:** independent API contracts for Android and web; mobile APIs evolve independently of web; backward compatibility for older Android releases; shared business logic behind both interfaces; engine and content changes ship without an app release.
- **Preference:** specified by the user
- **Alternatives rejected:** one shared REST API for web and Android — web changes would be tied to old Android releases' compatibility needs; a separate gateway service — another deployable and network hop on a single VPS, no benefit at year-1 scale (the adapter layer can be extracted later); header-based version negotiation — path versions are easier to route, log, cache and debug.
- **Consequences:** when `v2` exists, `v1` and `v2` are served side by side until no supported Android release depends on `v1` — adapter code only, since both map to the same services. OpenAPI covers only `/api/mobile/*`, with contract tests in CI. A thin client needs the network for most actions, so the Android Room cache and outbox must cover the session flow to keep transitions fast at ~150–200 ms latency.
- **Status:** decided

#### Versioning ◆
- **Choice:** API contract version ≠ Android app version. The contract version (`v1`, `v2`) names an explicitly supported HTTP contract; the app version (e.g. `1.4.2` and its numeric `versionCode`) names the installed binary. Each build has a compile-time default contract version; server-provided configuration may select another version the build supports. API origins are fixed and trusted per environment (production, testing), compiled into the app — remote configuration never changes the hostname.
- **Rules:**

  | Change | New API version? |
  |---|---|
  | Add optional response field | No |
  | Add new endpoint | No |
  | Add optional request parameter | Usually no |
  | Remove existing field | Yes, if breaking |
  | Change field type | Yes, if breaking |
  | Change response structure incompatibly | Yes |
  | Change internal business logic | No |
  | Change adaptive learning algorithm | No |

- **Preference:** specified by the user
- **Alternatives rejected:** remotely configurable API base URL — lets a configuration change redirect the app's credentials to any host (security, credential-handling and configuration risks).
- **Status:** decided

#### Minimum supported app version
- **Choice:** The mobile config endpoint returns `minSupportedVersionCode` and `recommendedVersionCode`. Below the minimum, the app shows a localized update screen and starts a Play in-app update (immediate); below the recommended version, it nudges (flexible update).
- **Why:** lets an API contract version be retired safely, and stops a release with a serious bug — without making the API URL configurable.
- **Status:** decided

#### Validation, types and contract
- **Choice:** Zod schemas are the source of truth for runtime validation and TypeScript types everywhere. OpenAPI is generated from them with `@asteasolutions/zod-to-openapi`, for `/api/mobile/*` only. OpenAPI Generator produces the Kotlin client and DTOs for Android.
- **Category:** New
- **Why:** API-first, schema-driven contracts (user principles).
- **Preference:** matched
- **Facts checked:** zod-to-openapi v8.0.0 added Zod v4 support; v7.3.x is the Zod v3 line — checked 2026-11-16. Pin a v8+ version against the Zod version in use.
- **Status:** decided

### Identity & access

#### Auth library & parent sign-in ◆
- **Choice:** Better Auth, self-hosted inside the TanStack Start app with its tables in PostgreSQL: Google OAuth and email/password with automatic account linking on a matching verified email; email verification, password reset and its built-in rate limiter (AC-A1–A1b); the bearer plugin for Android; staff sign-in for the back office with roles. Children do not use Better Auth (see *Child device linking*).
- **Category:** New
- **Why:** low cost, portability, identity data stays in the application database (K2); covers K5 parent requirements.
- **Preference:** matched
- **Alternatives rejected:** hosted identity (Auth0, Clerk, Firebase Auth) — per-user cost, identity data outside the database, lock-in; Keycloak / Zitadel — a separate stateful identity server on the single VPS; hand-rolled auth — password storage, verification and OAuth are commodity security code that is risky to write.
- **Facts checked:** Better Auth has a bearer plugin for non-cookie clients and a Device Authorization plugin (RFC 8628) — checked 2026-11-16.
- **Consequences:** Slaag runs its own identity: upgrades, security patches and deliverability of verification/reset emails are Slaag's job. One Google OAuth client per brand and platform (web origin, Android app ID). Cross-brand sign-in is open (research, below).
- **Status:** decided

#### Child device linking ◆
- **Context:** children have no sign-in details (AC-A8). A parent picks a child and taps "Link a device"; Slaag shows a one-time ~8-character code and QR, valid once, for that child only, expiring after 15 minutes (AC-A9). Redeeming it adds the child's profile to the device until the parent removes it (AC-A10). Better Auth's Device Authorization plugin runs the reverse flow (the device shows the code, a user approves elsewhere).
- **Choice:** A small linked-device module outside Better Auth. A child is a **User**; a linked device is one of the child's **sign-in methods**, working like a background passkey (revised 2026-12-17):
  - **Link codes:** created only by an authenticated parent for one of their children; ~8 characters from an unambiguous alphabet plus a QR encoding; stored hashed with child ID, 15-minute expiry and a used flag.
  - **Redemption:** the device creates a **non-exportable key pair** (Android Keystore; a non-extractable Web Crypto key in the browser, e.g. ECDSA P-256) and posts the code with the public key and device metadata; rate-limited per IP and per installation, invalid attempts counted; success marks the code used and registers a `linked_devices` row (child, brand, device label, public key, created, last seen).
  - **Background sign-in:** every ≤ 30 minutes the device signs a server-issued challenge (single use, valid 2 minutes); a valid signature from a non-revoked linked device yields a 30-minute signed access token (a JWT signed with Ed25519 through `jose`, keys from runtime secrets), verified on each request without a store lookup. The server holds no secret that could sign a child in.
  - **One kind of principal:** request handling resolves a *User signed in with a method* (Better Auth for parents and staff, the linked device for children); the request-context resolver adds the role from Account, and use cases authorise. A child sign-in policy allows only linked devices in year 1, so other child sign-in methods can be added later without remodelling.
- **Category:** Build
- **Why:** matches the PRD's parent-issued flow; keeps children out of Better Auth while treating them as Users, so other child sign-in methods (e.g. on devices a parent didn't link) can come later. A key pair can't be copied from app storage or a cookie.
- **Alternatives rejected:** credential-less child users in Better Auth plus a custom plugin issuing long-lived sessions — Better Auth upgrades touch custom session internals; Better Auth's Device Authorization plugin — its flow runs the other way; an opaque bearer device token — copyable off the device; platform passkeys (WebAuthn) — sync to the parent's other devices and need a fingerprint or PIN, so they can't sign a child in silently.
- **Consequences:** Slaag owns security-sensitive code (code generation, hashing, request signing and its replay protection, rate limiting, token lifecycle) — focused tests and a security review before the pilot. Child devices never hold parent credentials; revoking a device doesn't affect the parent's sessions. AC-A11 (a child using the parent's signed-in app) is handled by authorization: a parent may act for their own children without a linked device.
- **Status:** decided

#### Android session model (parents)
- **Choice:** Google sign-in through Android Credential Manager, which returns a Google ID token; the app passes it to Better Auth's ID-token sign-in (`signIn.social` with `idToken`), so there is no browser redirect. Email/password sign-in goes through the mobile API. Better Auth's bearer plugin returns a session token, stored encrypted with an Android Keystore key.
- **Category:** Integrate
- **Why:** native sign-in UX without a browser hop; Google blocks OAuth in WebViews. Each brand's Android app has its own OAuth client (K7).
- **Child mode on the parent's phone (AC-A11, decided 2026-12-17):** handing the phone over gives the app a signed, stateless hand-over token listing the account's children (nothing stored on the server; revised 2026-12-19), so the children can switch between their profiles without the parent; the parent's bearer token is then encrypted with a Keystore key that requires user authentication (BiometricPrompt, strong biometrics or the device screen lock) and is invalidated when a new biometric is enrolled. Unlocking releases the token to leave child mode. Without a secure screen lock, entering child mode ends the parent's sign-in and leaving means signing in again. Child mode opens on a profile picker where any child starts, switches or ends their turn (I55). In a browser, handing over ends the parent's sign-in there; getting back means signing in with password or Google, where a remembered Google account may sign the parent straight back in but is never fresh for sensitive actions (I50). Details: [IDENTITY-CONTEXT.md](logical-design/IDENTITY-CONTEXT.md) I9, I50, I55.
- **Alternatives rejected:** browser OAuth through Custom Tabs — clunkier UX and per-brand deep-link handling.
- **Facts checked:** Better Auth documents ID-token sign-in for Google (no redirect) in its v1.6 and v1.8 beta docs — checked 2026-11-16.
- **Status:** decided

#### Cross-brand parent sign-in
- **Choice:** one shared parent identity, a separate sign-in on each brand's domain (owner, 2026-12-19; IDENTITY-CONTEXT.md I47). Each brand runs its own Better Auth instance (its domain, cookie and Google client) over the same tables; Google's account ID is the same for every client, so the same Google account or email and password finds the same User on every brand (AC-B5). A parent who uses two brands signs in once on each.
- **Alternatives rejected (for now):** a central sign-in domain with redirects, or a token exchange between brand apps (single sign-on): more to build and not required by AC-B5; can be added later without changing the model.
- **Status:** decided

### Web application

#### Framework ◆
- **Choice:** TanStack Start (React + TypeScript) — see *Backend → Runtime & framework*.
- **Status:** decided

#### UI components & styling
- **Choice:** Mantine 9 (requires React 19.2+). Each request's brand record supplies the Mantine theme (colours, fonts, radius, mascot assets), so no component hard-codes "Slaag".
- **Category:** New
- **Why:** user choice. A full component library with forms, dates, notifications and modals speeds up the parent screens and the back office.
- **Preference:** specified by the user (recommendation was Tailwind + shadcn/ui)
- **Watch:** the child experience must still feel playful, so budget custom components for the session runner and gamification; measure bundle size and interaction speed on a low-end phone browser. SSR needs Mantine's colour-scheme script in the document head.
- **Facts checked:** Mantine 9.x is current (9.7.x) and requires React 19.2+ — checked 2026-11-16.
- **Status:** decided

#### Data fetching & forms
- **Choice:** TanStack Query over Server Functions (caching, prefetching the session's next questions, optimistic answer submission); TanStack Form with Zod validators.
- **Category:** New
- **Why:** same TanStack family as the framework; Zod schemas shared with the server.
- **Preference:** matched
- **Status:** decided

#### Internationalisation
- **Choice:** Paraglide JS: compiled, typed message functions; unused messages tree-shaken; language from the URL path (`/af`, `/en`) via the router `rewrite` option and `paraglideMiddleware` on the server, falling back to the family's saved language (K8 order: explicit choice → entry point → default `af`).
- **Category:** New
- **Why:** missing keys are compile errors, which supports the AC-X1 "no hard-coded text" check; small bundles for low-end phones.
- **Preference:** matched
- **Facts checked:** Paraglide has a documented TanStack Start setup (Vite plugin, router rewrite, server middleware) — checked 2026-11-16.
- **Status:** decided

#### Offline behaviour
- **Choice:** No service worker. When a session starts, its questions are prefetched into memory (TanStack Query); answers post asynchronously with retries, so transitions never wait on the server.
- **Category:** New
- **Why:** keeps the web app simple for the February deadline while meeting the fast-transition principle.
- **Preference:** specified by the user (recommendation was an installable PWA with an IndexedDB answer queue)
- **Trade-off accepted:** answers still queued in memory are lost if the page reloads or the browser kills the tab mid-session. iPhone users can't install the app or get web push; parents rely on email (as the PRD already states).
- **Status:** decided

#### Landing pages
- **Choice:** routes inside the TanStack Start app, prerendered or SSR: language paths (`/af`, `/en`) via Paraglide; partner co-branded landing pages (PRD Revision 11) rendered from Marketing's partner and landing-link records; brand theme from the brand record; campaign tags carried into sign-up (K8 entry-point rule).
- **Why:** one deploy, one i18n and brand setup, no funnel hand-off between two apps.
- **Alternatives rejected:** a separate Astro site — duplicates brand and i18n setup; a hosted site builder — monthly cost, K7/K8 rules enforced by hand.
- **Status:** decided

#### In-app reminders
- **Choice:** when the web app opens, the server returns due reminders (next suggested session, upcoming tests); they show as in-app notices. No web push (no service worker).
- **Status:** decided (default — follows from the offline decision; revisit if web push is wanted)

### Android

#### Language, UI toolkit, architecture ◆
- **Choice:** Kotlin; Jetpack Compose; MVVM + Repository; Retrofit + OkHttp using the client generated from OpenAPI. Supporting choices are in the sections below (Hilt, Room, WorkManager, DataStore, flavors).
- **Category:** New
- **Why:** mainstream native Android stack; Compose fits a state-driven, playful UI, and with baseline profiles performs acceptably on low-RAM devices (verify on a 2 GB device, K4). The app is a thin presentation layer over the mobile BFF.
- **Preference:** matched
- **Alternatives rejected:** React Native / Flutter — user preference, and they add a runtime on low-RAM phones while sharing little, since business logic lives on the server; Kotlin Multiplatform shared logic — the shared logic is in server-side TypeScript; XML Views — Compose is the current toolkit.
- **Consequences:** two UI codebases (React web, Compose Android), so every screen is built twice — the thin-client rule keeps that to presentation only. Performance is measured on a real 2 GB device before the pilot (startup, memory, session transitions). Play's target-API requirement moves yearly — plan an annual SDK bump.
- **Status:** decided

#### SDK levels & low-RAM targets
- **Choice:** minSdk 26 (Android 8.0), targetSdk 36 (Android 16), compileSdk 37. Baseline profiles from the first release; startup and memory checked on a real 2 GB RAM phone before the pilot.
- **Category:** New
- **Why:** Play requires new apps and updates to target API 36 since 2026-08-31; Compose 1.12 compiles against API 37. minSdk 26 reaches nearly all active devices, including budget Android Go phones (K4), without legacy workarounds.
- **Facts checked:** Play target API 36 requirement (deadline 2026-08-31; API 37 expected next); Compose 1.12 (August 2026) needs compileSdk 37 and AGP 9.1.1+ — checked 2026-11-16.
- **Status:** decided

#### Dependency injection
- **Choice:** Hilt
- **Why:** standard, compile-time checked, integrates with ViewModel, WorkManager and Compose navigation.
- **Status:** decided

#### Local storage & async answer sync
- **Choice:** when a session starts, its questions are prefetched into Room. Answers go to a Room outbox and are synced by WorkManager, which retries on connectivity and survives the app being killed. DataStore holds settings; the device token is stored encrypted with an Android Keystore key. The app reports its outbox size and last sync time to the server.
- **Category:** New
- **Why:** low-RAM phones kill background apps often; an outbox means no answer is lost, and transitions never wait on the ~150–200 ms round trip to the EU. Stays a thin client: Room is a cache and outbox, not a second source of truth.
- **Alternatives rejected:** in-memory with retries — answers lost when Android kills the app; full offline sessions — too much sync work before February.
- **Status:** decided

#### Push
- **Choice:** Firebase Cloud Messaging (HTTP v1 API), sent by the worker from Notifications' own delivery table, not from pg-boss jobs (2026-12-27, NOTIFICATIONS-CONTEXT.md N4): prep session reminders and alerts. One Firebase project per brand (K7); notification text rendered server-side from per-language templates (K8). Android notification channels per notification type.
- **Category:** Integrate
- **Why:** FCM is the delivery path on Play devices; sending from our own worker adds no processor beyond Google.
- **Alternatives rejected:** OneSignal / Novu — another processor holding children's device tokens, for features year 1 doesn't need.
- **Status:** decided

#### Per-brand build flavors
- **Choice:** a `brand` product-flavor dimension. Each flavor (first: `slaag`) sets applicationId, app name, launcher icons, theme colours, `google-services.json` (its own Firebase project), Google OAuth client ID, and API origins per environment. Brand-neutral code lives in `main`. Adding a brand means a new flavor folder, its configuration and its own upload key. Combined with debug/release build types.
- **Why:** Play requires a separate applicationId, listing and signing key per app (K7); flavors keep one codebase.
- **Status:** decided

#### QR scanning
- **Choice:** Google code scanner (Play Services `GmsBarcodeScanning`): a ready-made scanner UI, no camera permission, model supplied by Play Services so the APK stays small. Manual entry of the 8-character code is always offered.
- **Alternatives rejected:** CameraX + ML Kit — more code, camera permission; ZXing — older, weaker on low-end cameras.
- **Status:** decided

#### Crash reporting & performance
- **Choice:** Sentry (EU data region) on Android, web and backend, with distributed tracing linking app requests to API errors. Play Console Android Vitals (crash and ANR rates) alongside, with no SDK.
- **Category:** Buy
- **Why:** one tool across all three tiers; EU region keeps the POPIA processor list simple.
- **Alternatives rejected:** Crashlytics + Sentry — two tools, no cross-client tracing; self-hosted GlitchTip — extra load and operations on the single VPS.
- **Notes:** scrub children's names and answer text from events (`beforeSend`); no session replay on child screens.
- **Status:** decided

#### Distribution
- **Choice:** signed AABs uploaded from GitHub Actions with Gradle Play Publisher: internal track (team) → closed testing track (January 2027 pilot families) → production with staged rollout (February 2027). Play App Signing; upload key in GitHub secrets.
- **Category:** Integrate
- **Facts checked (2026-11-16, third-party sources):** new *personal* Play developer accounts (created after 2023-11-13) must run a closed test with at least 12 testers opted in for 14 consecutive days before production access, per app. *Organization* accounts are exempt but need a D-U-N-S number (reported up to 30 days to obtain).
- **Timeline risk:** register Slaag Group as an organization developer account now (D-U-N-S first). With a personal account, the January closed pilot can double as the 12-tester/14-day test if it starts by mid-January.
- **Status:** decided

### Shared web/Android

#### Translation source of truth
- **Choice:** Paraglide/inlang message files (JSON per language) in `packages/i18n` are the only source. A build step generates Android `strings.xml` per language (`values-af`, `values-en`); email and push templates use the same messages server-side. Translators edit with inlang's editor or through PRs. CI fails on keys missing from any enabled language.
- **Why:** one set of strings for every surface (K8, AC-X1) with no extra service while only Afrikaans is live.
- **Alternatives rejected:** Tolgee — another service to run; Crowdin/Lokalise — paid, overkill for one live language.
- **Status:** decided

#### Design tokens & brand theming
- **Choice:** `packages/brands/<brand>.json` holds colours, typography, radii and mascot asset keys. A build step generates the Compose theme for each Android flavor and seeds the brand's Postgres record, which drives the Mantine theme at runtime.
- **Why:** one edit updates both clients; no drift (K7).
- **Status:** decided

### Integrations

#### AI: page reading, content pipeline and fallback grader ◆
- **Context:** content comes from PDFs of phone photos of Afrikaans textbook pages with no text layer. Each page becomes typed facts — verbatim plus 1–2 paraphrases, importance tier, links, textbook-index and CAPS tags — and questions with model answers and rubrics are generated from them. Curators review every fact (Gate 1); question review is risk-based (Gate 2). The launch library is roughly 10,000 pages.
- **Choice:**
  - **Page reading:** Claude Sonnet 5.5 (`claude-sonnet-5-5`) transcribes each page verbatim with layout cues (headings, margin keywords, captions, diagram regions). *2026-12-14 (fact-extraction spike, `spikes/fact-extraction/`):* each request carries **one rendered page image**, not the source PDF, at a working size the pipeline controls; the source's language ("Language: Afrikaans.") is stated in every request; and the prompt is followed by a **textbook profile** for the series (its box types and what each maps to, running headers, typeface quirks, illustration style), which stays the same for every page of a series and so suits prompt caching. Large production runs use the Message Batches API (50% cost, asynchronous); urgent ingestion uses the real-time API. No separate OCR engine for now.
  - **Candidate extraction (decided 2026-12-14, fact-extraction spike):** Claude Sonnet 5.5 (`claude-sonnet-5-5`) turns a whole unit's transcripts into fact candidates by **semantic analysis** (spike prompt `candidate-extraction.v5.md`): a discourse map (theme, sections, each section's central claim), atomic propositions, salience 0–100 with a short reason, a Rhetorical Structure Theory tree (nucleus/satellite with a typed relation: elaboration, explanation, cause, result, condition, qualification, example, evidence, background, purpose; lists and sequences as co-nuclei) and relations outside the tree (contradicts, qualifies, contrast, related). Stories, activities and reflection passages give take-aways only, never facts. Key terms are tagged and boosted by rule after the model's proposal (PRD AC-C26). It runs once per unit from the confirmed index tree (usually 2–3 pages), with every page's transcript labelled by page and no neighbouring-page context, once all of the unit's pages are read (see `spikes/fact-extraction/TODO.md`). Measured on Unit 1 (3 pages): $0.32 at full price, about $0.05 a page at batch rates, about $540 per 10,000 pages; output and reasoning are 94% of the cost.
  - **Question generation:** Claude Opus 5.5 (`claude-opus-5-5`) generates questions with model answers and rubrics (not re-tested by the spike). Bulk runs use the Batch API; curator-initiated "generate more questions" uses the real-time API. Structured outputs validated against the Zod schemas.
  - **Grader:** Claude Haiku 5.5 (`claude-haiku-5-5`) primary and Claude Sonnet 5.5 (`claude-sonnet-5-5`) escalation, real-time, behind `AnswerEvaluationService` (see *Engine → Answer evaluation*).
  - **AI review (year-1 default reviewer):** an independent check of every fact candidate, anchor and question, with a different prompt and ideally a different model from the producer (now that Sonnet 5.5 extracts, the review of fact candidates uses a different prompt, and the reviewer model is **open**: Opus 5.5 is the different-model option), at batch rates. Confident → approved; doubtful → curator queue.
  - **Matching and duplicate checks:** Claude Haiku 5.5 at batch rates — one call per page to match fact candidates against a shortlist of existing facts (same CAPS subtopic, old page version), and one call per fact per generation run to drop duplicate questions. No vector index or embedding model (decided 2026-11-23).
  - All calls go through pg-boss and a thin AI-client module in `packages/core`, so models and providers are configuration.
- **Category:** Integrate
- **Why:** one vendor and one DPA for all generative work; the Batch API halves the cost of non-urgent work; token cost for ~10,000 pages is small next to curator review time, so quality (fewer Gate 1/Gate 2 edits) is worth paying for.
- **Preference:** specified by the user (recommendation for reading was a hybrid OCR engine + Claude)
- **Alternatives rejected:** a dedicated OCR engine (Google Cloud Vision / Document AI) plus an LLM — deferred: stronger verbatim fidelity, but another vendor and pipeline step before the pilot; it can slot in ahead of extraction later. Open-source OCR (Tesseract / PaddleOCR) on the worker — weaker on curved, low-light phone photos and uses the single VPS's CPU. Sonnet 5.5 for extraction and generation — curator time costs far more than the token difference. *2026-12-14:* Haiku 5.5 for page reading — about a tenth of Sonnet's cost, but in the spike it quietly changed or added words in small print (keyword boxes, diagram labels), where the key terms are; the saving (about $165 per 10,000 pages at batch rates) is less than the curator time and the risk of wrong key terms reaching learners. Native PDF input for page reading — pages inside a PDF reached the model at about a third of the resolution of a page image, and Sonnet then misread small print (3 wrong words on 3 pages, against none with one page image per request), for no saving. Sonnet 5.5 as fallback grader — ~20× Haiku's cost per answer, so the cost cap is reached sooner. Several page images in one page-reading request — possible at full resolution (unlike a PDF, whose pages the provider re-renders at about a third of it), but each image costs the same tokens either way, so it saves only request count while making answers longer, retries larger and page mix-ups possible (decided 2026-12-17). Claude Haiku 5.5 for candidate extraction — about 14× cheaper ($0.023 against $0.32 for Unit 1), but it left out a key term (*deursettingsvermoë*) with the fact explaining it, merged three listed points into one fact and changed a take-away's meaning: missing content and shifted meaning are harder for a curator to catch than misread words (spike, 2026-12-14); Claude Opus 5.5 for candidate extraction — not needed: Sonnet's v5 analysis was judged very good at about half the price.
- **Facts checked (2026-11-16, Claude API reference cached 2026-11-03):** prices per million tokens input/output — Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, Haiku 5.5 $0.10/$0.50 (Haiku up to 100K-token prompts); Batch API runs asynchronously at 50% cost; PDF input up to 600 pages / 32 MB per request. *Measured 2026-12-14 (through OpenRouter, pinned to Anthropic):* every 2040 × 2640 px page image cost the same ~5,400 input tokens (with the v1 prompt), which suggests the API scales images to a fixed size before reading, so a larger working copy buys nothing; a page inside a PDF costs ~1,900. Page reading cost about $0.036 per page on Sonnet 5.5 with prompt v2 and the profile (real-time price; the Batch API halves it), $0.077 on Opus 5.5 and $0.003 on Haiku 5.5.
- **Consequences:**
  - Verbatim risk: a vision model may silently normalise wording. Gate 1 compares verbatim facts with the page image; if the pilot's edit rate on verbatim text is high, add an OCR engine.
  - The page-reading prompt (spike v3) asks for highlighted words as `**word**`, groups diagram labels under the figure they point at (e.g. `Meisie:`, `Seun:`), leaves out running footers and page numbers (the number goes in `printedPageNumber`), and forbids any text of the model's own in a transcript. The extraction prompt must know these conventions.
  - Original scans are the master copy (Google Drive keeps the only originals): keep them in colour at full resolution. Coloured boxes are importance signals, greyscale saves almost nothing, and a lower-quality scan caps every later step. Smaller working copies are made in the pipeline.
  - The page renderer copies a page's embedded photo out unchanged when the page is a single image (phone-scanner PDFs), and renders the page only otherwise (for example PDFs re-saved with "Microsoft Print to PDF", which store each page as dozens of image strips).
  - Code must follow the current API surface: `effort` instead of disabling thinking, structured outputs instead of forced tool choice, no assistant prefill, and handling `refusal` stop reasons with server-side fallbacks enabled on Opus 5.5 and Sonnet 5.5.
  - Batch results arrive in any order and within hours, so ingestion state is tracked per page and per job.
- **POPIA:** the content pipeline sends textbook content only; the fallback grader sends answer text with no names or identifiers. Sign Anthropic's DPA and list Anthropic as a processor.
- **Status:** decided

#### Transactional email
- **Choice:** Amazon SES in an EU region, sending from per-brand verified domains (SPF, DKIM, DMARC). Templates written with React Email (TSX) using Paraglide messages, rendered and sent by the worker from Notifications' own delivery table (2026-12-27, NOTIFICATIONS-CONTEXT.md N4). Send, delivery, bounce, complaint and reject events come back through **Amazon SNS** to a webhook inbox: SES can't call our site itself, and SNS is the simplest AWS service that can. Reports SNS can't deliver wait in an Amazon SQS queue (dead-letter queue). Same AWS account and EU region (confirmed by the owner, 2026-12-28).
- **Category:** Buy
- **Why:** lowest cost at volume (about $0.10 per 1,000 emails); EU region consistent with EU hosting; templates stay in TypeScript.
- **Alternatives rejected:** Postmark — better out-of-the-box deliverability but costs more; Resend — younger company, data region to verify.
- **To do:** request SES production access (leave the sandbox) early; warm up the sending domain before the pilot.
- **Status:** decided

#### Payments
- **Choice:** PayFast
- **Category:** Integrate
- **Why:** fixed by the PRD (K6).
- **Spike results (2026-12-01; [PAYFAST-SANDBOX-SPIKE.md](spikes/PAYFAST-SANDBOX-SPIKE.md#7-findings)):** subscription checkout with pro-rata or R0 initial amount and billing on the 2nd, ITN verification, `fetch`, amount change by API (no ITN), cancel by API (with ITN) all work; minimum charge R5; no card details or card-expiry signal; ad-hoc charges on a subscription token always take the recurring amount; the onsite modal fails on a plain-HTTP page (re-test on HTTPS). Failure and retry behaviour couldn't be observed in the sandbox.
- **Status:** decided

### Back office

#### Approach
- **Choice:** a separate TanStack Start + Mantine app, `apps/backoffice`, on its own subdomain, reusing `packages/core` and `packages/db`. Staff sign-in through Better Auth with the same methods as parents (Google or email/password); only invited staff with permissions get in (IDENTITY-CONTEXT.md I12). Covers photo-PDF intake from Drive, ingestion status, Gate 1 fact review, question generation, Gate 2 review, versioning, brand/settings records, offers (Billing), marketing campaigns, partners and landing links (Marketing), and the per-device support timeline.
- **Why:** no admin code in the parent/child bundle; independent deploys and access policy.
- **Alternatives rejected:** `/admin` inside the main app — admin code and permissions next to the child experience; an admin framework (Refine) — review queues and side-by-side page/fact review would still be custom.
- **Status:** decided

### Hosting & infrastructure

#### Provider & region ◆
- **Context:** the approved PRD says learner data is "hosted in South Africa (a local cloud region)". The user chose Hetzner Cloud for cost, portability and vertical scaling. Hetzner Cloud has no South African location. Users are Afrikaans-speaking families in South Africa and the product processes children's data under POPIA; section 72 allows transfer outside South Africa when the recipient is bound by law or agreement providing adequate protection (GDPR is such a regime), or with consent. Year-1 load is modest, with peaks in exam periods.
- **Choice:** host the whole platform (web app, REST API, Better Auth, PostgreSQL) on Hetzner Cloud in the EU: Germany (Falkenstein or Nuremberg) by default, Helsinki if capacity requires. Sign Hetzner's GDPR data-processing agreement; the privacy notice states that data is stored in the EU; amend the PRD's hosting constraint to match (pending).
- **Category:** Buy
- **Why:** lowest infrastructure cost and minimal lock-in (user principles).
- **Preference:** matched (the user chose to amend the PRD rather than host in South Africa)
- **Alternatives rejected:** a South African VPS with the same Docker setup (e.g. Vultr Johannesburg) — higher cost for equivalent capacity, though it stays available because the setup is portable; hyperscaler South African regions (AWS af-south-1, Azure South Africa North, Google Cloud africa-south1) — much higher cost and pull towards provider-specific services; Hetzner for the pilot then a South African host — a migration in launch month.
- **Facts checked:** Hetzner Cloud locations are Nuremberg, Falkenstein, Helsinki, Ashburn, Hillsboro and Singapore, none in Africa (Hetzner docs). Third-party reports say cost-optimised CX plans showed "currently unavailable" in October 2026 and prices rose in June 2026 (CX33 ≈ €8.49/month). Checked 2026-11-16; confirm CX availability when provisioning — regular shared-vCPU plans are the fallback.
- **Consequences:**
  - ~150–200 ms round trip from South Africa: clients prefetch the session's questions and sync answers asynchronously; images come from Cloudflare's South African edge.
  - POPIA s72 obligations: Hetzner DPA, privacy-notice wording, and a list of all processors and their locations (see *Processors*).
  - "Your child's data stays in South Africa" can't be used as a trust message to parents.
  - Revisit if a regulator, school partner or parent feedback requires South African residency, or if pilot latency hurts the experience. Docker keeps a move to a South African host to days, not weeks.
- **Status:** decided

#### Server size, topology, containers, deployment
- **Choice:** start on one 4 vCPU / 8 GB VPS (CX33) running web, worker, Better Auth and PostgreSQL; resize to 8 vCPU / 16 GB (CX43) manually during exam periods; Docker images; separate the database or scale horizontally only when justified.
- **Category:** New
- **Why:** low cost, portability and vertical-first scaling (user principles); simplest operational setup for K1.
- **Preference:** matched
- **Status:** decided

#### Deployment and server-management tool
- **Choice:** undecided. Coolify was proposed; the owner reopened this on 2026-12-19, so no design may depend on a particular tool.
- **Needs:** deploys the same Docker images to production and staging; encrypted runtime secrets per environment; scheduled jobs such as `pg_dump`.
- **Status:** pending

#### Environments
- **Choice:** production on the Hetzner VPS. Staging on the user's on-premises Proxmox host: a Docker VM managed by the same deployment tool as production, reachable at `staging.<domain>` through the existing Traefik proxy on the k3s cluster, with router port forwarding already in place.
- **Why:** free staging capacity on existing hardware; same Docker images and deployment as production for parity.
- **Preference:** specified by the user
- **Notes:** staging runs in a Docker VM and Traefik routes the staging hostname to it. Staging holds synthetic or anonymised data only — never real children's data (POPIA; the staging host is outside the production DPA chain). Restrict the deployment tool's remote access; keep staging behind basic auth or an allow-list if pilot testers don't need it.
- **Status:** decided

#### Edge & DNS
- **Choice:** Cloudflare DNS and the Free-plan proxy for all brand domains: DDoS shielding, TLS, caching, the basic managed ruleset, and the one edge rate-limiting rule on code redemption and sign-in. The VPS firewall accepts web traffic only from Cloudflare IP ranges. Application-level rate limits (Better Auth's limiter, device-code redemption limits) stay the primary protection.
- **Category:** Buy (free tier)
- **Why:** $0 extra; the Cloudflare account already exists for R2 and the CDN. Upgrade a domain to Pro (~$20–25/month per domain, unconfirmed) only if attacks appear.
- **Alternatives rejected:** Pro from day 1 — protection before there's traffic to protect; DNS only — no edge DDoS protection.
- **Facts checked:** Free plan includes a basic managed WAF ruleset and about one rate-limiting rule; Pro adds fuller managed rulesets and more rules — third-party sources disagree on exact limits, checked 2026-11-16.
- **POPIA:** Cloudflare sees traffic in transit; list it as a processor.
- **Status:** decided

#### Secrets
- **Choice:** runtime secrets as encrypted environment variables per environment, through whichever deployment tool is chosen; build and release secrets (Play upload key, GHCR token) in GitHub Actions secrets. Brand records reference secrets by name.
- **Status:** decided

### Delivery

#### Source control, CI/CD, registry
- **Choice:** GitHub; GitHub Actions; GitHub Container Registry.
- **Category:** New
- **Preference:** matched
- **Status:** decided

#### Release strategy & code quality tooling
- **Choice:** trunk-based development: short-lived branches → PR (CI: lint, tests, contract tests) → `main`. Merges to `main` auto-deploy to staging; a version tag promotes the same container image to production. Android `versionCode` comes from the CI build number. Database migrations follow expand/contract so older Android builds keep working. Biome (lint + format) for TypeScript; ktlint + detekt for Kotlin; Renovate for dependency updates.
- **Why:** small team, fast pilot fixes; the image tested in staging is the one released.
- **Alternatives rejected:** ESLint + Prettier — slower, two tools; GitFlow — more ceremony than a small team needs.
- **Status:** decided

### Quality

#### Testing tools
- **Choice:** Vitest for core services with Testcontainers Postgres; contract tests checking `/api/mobile` responses against OpenAPI; Playwright for web E2E; Android JUnit + Turbine + Compose UI tests and Maestro flows for sign-in, device linking and a session. All in GitHub Actions.
- **Alternatives rejected:** a lean pilot set with manual Android E2E — device linking and sessions are too central to test by hand only.
- **Status:** decided

### Operations

#### Error tracking
- **Choice:** Sentry (EU region) for Android, web and backend — see *Android → Crash reporting & performance*.
- **Status:** decided

#### Logging, metrics, uptime
- **Choice:** structured JSON logs (pino) shipped to Better Stack (EU region); external uptime and heartbeat checks (including pg-boss job heartbeats) with phone/SMS alerts.
- **Category:** Buy
- **Why:** one tool; uptime checks must run outside the single VPS to catch an outage.
- **Alternatives rejected:** Grafana Cloud + UptimeRobot — more setup; Coolify built-in only — no external alerting.
- **Status:** decided

### Analytics

#### Product & behaviour analytics
- **Choice:** server-side product events only, written to Postgres by the shared services (sessions started/completed/abandoned, tests added, strategy switches, suggestions ignored, repeated failures on a fact). No third-party analytics SDK on any screen. The back office gets a per-device support timeline (events, errors, app version, last sync) and an alert when a device's answer outbox hasn't synced. Campaign attribution comes from tagged links carried into sign-up (Marketing `Touchpoint`). *2026-11-24: confirmed — no ad-platform browser tag (no Meta Pixel); conversion and lifecycle events go to Meta from the server through the Conversions API. See [ARCHITECTURE.md › Marketing](logical-design/ARCHITECTURE.md#marketing-campaigns-attribution-and-ad-platforms).* Analysis by SQL (a BI tool such as Metabase can be added later).
- **Category:** Build
- **Why:** children under 13 use the app — no tracking SDK keeps Play Families policy and POPIA simple; the engine already records outcomes server-side. Crash and error diagnosis is covered by Sentry, Android Vitals and Better Stack.
- **Preference:** specified by the user
- **Alternatives rejected:** PostHog EU on parent/landing pages — another processor; Plausible/Umami — not needed while campaign links are tagged; Firebase Analytics/GA4 — device identifiers on child screens.
- **Status:** decided

## Requirement coverage

| Constraint | Satisfied by |
|---|---|
| K1 Pilot Jan 2027 / launch Feb 2027 | Familiar TypeScript + Kotlin stack; one monorepo and one VPS; managed services for email, errors, logs; Batch API ingestion. **Risk:** large scope for ~7 weeks; Play organization account (D-U-N-S) is on the critical path |
| K2 EU hosting + POPIA s72 | Hetzner EU; EU regions for SES, Sentry, Better Stack; DPAs with every processor (below); no analytics SDK; no identifiers sent to AI providers. **PRD amendment pending** |
| K3 Web + Android, same features | TanStack Start web; native Android; mobile BFF over shared services |
| K4 2 GB phones, < 5 MB/session | Native Compose + baseline profiles; minSdk 26; Room question cache; images via Cloudflare CDN; test on a real 2 GB device |
| K5 Parent sign-in; child device linking | Better Auth; linked-device module (device key pair); Google code scanner |
| K6 PayFast web-only, webhook lifecycle | Webhook inbox + pg-boss; no prices in Android (thin client) |
| K7 Multi-brand | Brand records in Postgres; Android product flavors; brand token JSON; per-brand OAuth, Firebase, SES domains, PayFast merchants; cross-brand sign-in decided: one shared identity, a separate sign-in per brand (IDENTITY-CONTEXT.md I47) |
| K8 Language-driven | Paraglide + inlang files as single source → Android strings.xml, emails, push; CI fails on missing keys |
| K9 AI pipeline + grader | Sonnet 5.5 page reading and candidate extraction, Opus 5.5 question generation; Haiku 5.5 grader with Sonnet 5.5 escalation. **Open:** Afrikaans accuracy (research) |
| K10 Push, email, in-app | FCM and SES + React Email from Notifications' own queue; in-app reminders on web open |
| K11 Back office | `apps/backoffice` (TanStack Start + Mantine); Google Drive source repository |
| K12 Engine + scheduled work | `packages/core` services; pg-boss schedules (missed sessions, digests) |

## Processors (POPIA s72 / privacy notice)

| Processor | Purpose | Data | Location |
|---|---|---|---|
| Hetzner | Hosting, database | All application data | EU (Germany/Finland) |
| Cloudflare | DNS, proxy, R2, CDN, backups | Traffic in transit; content images; encrypted database backups | Global edge; EU bucket option |
| Google | Sign-in, FCM push, Drive (sources), Play | Parent identity, device push tokens, push text (including a child's first name and score), textbook sources | Global |
| PayFast | Payments | Parent billing details | South Africa |
| Amazon SES | Email | Parent email addresses, email content | EU region |
| Amazon SNS and SQS | Delivery reports about emails, from SES to Slaag; undelivered reports kept for up to 14 days | Email addresses of parents and staff, subject lines, time and result of delivery. Never the email's text | Same EU region as SES |
| Anthropic | Content pipeline, fallback grading | Textbook content; answer text without identifiers | US (check inference location options) |
| Sentry | Error tracking | Technical errors, scrubbed of names/answers | EU region |
| Better Stack | Logs, uptime | Server logs (avoid personal data in logs) | EU region |

## Cross-check findings (2026-11-16)

- **Compatibility:** Mantine 9 needs React 19.2+ (fine with TanStack Start 1.0); pg-boss 12 needs Node ≥ 22.12 — use the current Node LTS in all containers; Compose 1.12 needs AGP 9.1.1+; zod-to-openapi v8+ for Zod v4. No conflicts found.
- **Duplication:** backups go to Cloudflare R2 rather than adding Hetzner Object Storage, so object storage is one service. Sentry (errors) and Better Stack (logs, uptime) are complementary, not duplicates.
- **Web/Android consistency:** Android keeps unsent answers in a Room outbox; the web keeps them in memory only (accepted trade-off). Both use the same i18n source, brand tokens and server-side events; the web uses Server Functions and Android the versioned mobile API, both over the same services.
- **Timeline:** about 7 weeks to the pilot. The critical path is the Play organization account, the Afrikaans grader evaluation set, the device-linking security review, SES production access, and testing on a real 2 GB phone.

## Cost estimate (paid services)

Rough monthly estimates, checked 2026-11-16 from third-party sources where noted; confirm on each vendor's pricing page.

| Service | Launch | 10× usage | Notes |
|---|---|---|---|
| Hetzner CX33 (+IPv4) | ~€9 | CX43 ~€16.50 in exam periods | Prices raised June 2026; CX availability to confirm; Hetzner backups add a % of server price |
| Cloudflare (DNS, proxy, CDN) | $0 | $0 | Free plan; Pro ~$20–25 per domain only if needed |
| Cloudflare R2 | ~$0–5 | ~$5–15 | Free tier then per GB stored; no egress fees |
| Amazon SES | <$5 | ~$10–30 | ~$0.10 per 1,000 emails |
| Claude (ingestion, one-off) | ~$900–1,300 total | per new textbook | at batch rates for ~10,000 pages: Sonnet 5.5 page reading ~$180 and candidate extraction ~$540 (measured in the fact-extraction spike), plus AI review and Opus 5.5 question generation (estimate) |
| Claude Haiku 5.5 (grading, every written answer) | <$10 | ~$250 (~$3,000/year) | ~$0.00015 per written answer with the fixed instructions cached (~$0.0002 without) × ~20M written answers/year (66M answers × ~30% written; ARCHITECTURE.md › sizing). Estimate; written share measured in the pilot |
| Claude Sonnet 5.5 (grading escalation) | <$10 | ~$170 per 5% escalation rate: 5% ~$170 (~$2,000/year) · 10% ~$330 (~$4,000/year) · 20% ~$670 (~$8,000/year) | ~$0.002 per escalation with caching and only the uncertain key points re-judged (~$0.004 without) × escalation rate × ~20M written answers/year. Trigger not narrowed in v1; the rate is measured in the grader spike. The 20% case is the old Phase 3 "borderline" guess, not data. Bounded per session by the cost cap and per child by the 300/day limit |
| Claude Sonnet 5.5 (AI review of facts and questions) | ~$500–1,000 total | per new textbook | Rough: ~1 batch call per page for fact candidates (page image + candidates) and ~1 per fact for its questions, at batch rates (estimate; measured on the first textbook) |
| Claude Haiku 5.5 (fact matching, duplicate questions) | <$5 | per new textbook | ~1 call per page + 1 per fact per generation run, batch rates (estimate) |
| Sentry | $0 | ~$26+ | Free developer tier, then team plan (confirm) |
| Better Stack | $0 | ~$25+ | Free tier, then paid (confirm) |
| Google Play developer account | $25 once | — | |
| Staging | $0 | $0 | On-prem Proxmox |

## Open issues

- **Play developer account (deadline risk):** create an organization account for Slaag Group now — D-U-N-S can take up to 30 days. Also check Play's Families policy obligations for an app used by children under 13 (target audience declaration, permitted SDKs, data practices).
- **PRD amendments not yet applied.** Another session regenerates `docs/PRD.md` from `.omc/specs/deep-interview-slaag-prd.md`, which overwrote an earlier edit. Make these changes through that spec:
  1. ~~Constraints and Technical Context: hosting outside South Africa~~ — **done 2026-11-16** (PRD Revision 12: international hosting allowed under POPIA s72; the PRD stays provider-neutral, so EU/Hetzner remains recorded here only).
  2. ~~Engine constraint, AC-E8 and Technical Context: grading by evaluation model with confidence threshold, not keyword/semantic similarity~~ — **done 2026-11-16** (PRD Revision 13).
- **Research — grader Afrikaans accuracy (AC-E9):** Haiku 5.5 Verdict and key-point agreement and Sonnet escalation rate on a labelled evaluation set before the January 2027 pilot (*Engine → Answer evaluation*).
- **Deployment and server-management tool:** undecided (Coolify was proposed; reopened 2026-12-19). See *Hosting & infrastructure → Deployment and server-management tool*.
- **PayFast amount changes:** confirm the subscription API can change the recurring amount for partner-campaign discounts (PRD Revision 11).
- **POPIA s72 follow-ups:** sign DPAs with every processor listed above; privacy notice states EU storage and lists processors.
