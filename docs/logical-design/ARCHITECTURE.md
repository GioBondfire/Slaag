# Architecture

Logical design only: technology-neutral. Components are named by role; technology choices live in [../TECH-STACK.md](../TECH-STACK.md). Requirements: [../PRD.md](../PRD.md). Context inventories (modules, layers, use cases, ports, adapters): [CONTENT-CONTEXT.md](CONTENT-CONTEXT.md), [BILLING-CONTEXT.md](BILLING-CONTEXT.md).

## System Context

**What the system does.** A multi-brand, multi-language platform that helps parents of Grade 4–7 children prepare them for school tests and exams. A parent subscribes per **account** on the web and adds up to 3 children with their textbooks. A parent or child adds a test with a date and scope. An adaptive engine drills the child towards mastery of curator-reviewed, importance-weighted facts from the child's own textbook. Content is produced in a back office where AI drafts and curators review. Marketing campaigns per school term bring families in and are measured end to end. Year 1 runs one brand with Afrikaans only. No code may assume a particular brand or language.

**Actors.** Parent (a User with the Parent role in an Account; web, Android), child (a User with the Child role; signs in only through a linked device in year 1, or uses the parent's app), content curator and system administrator (back office, web only); moderators (Prep), staff (partners, offers, marketing campaigns, support).

**Delivery channels.** Responsive web app, Android app (through a versioned mobile API), back office.

**Outbound integrations (by role).**
| Role | Used by | Purpose |
|---|---|---|
| Payment provider | Billing | Checkout, recurring billing, card update, amount change, status webhooks; one merchant account per brand |
| Ad platform (Meta in year 1) | Marketing | **Marketing API:** weekly import of spend and results per ad campaign, ad set and ad. **Conversions API:** server-side conversion and lifecycle events. **Custom Audiences API:** hashed Parent-user emails per audience segment |
| Social identity provider | Identity & Access | Parent sign-in (alongside email + password) |
| Transactional email provider | Notifications | Parent emails, digests, billing notices |
| Push notification provider | Notifications | Parent and child push on Android |
| AI document-reading and content-generation provider | Content | Page reading, fact extraction, paraphrases, index/curriculum tagging, question + model answer + rubric generation |
| LLM grading provider | Prep Engine | Second step of the grader for borderline written answers, cost-capped |
| Object storage | Content | Page images, diagram crops |

**Load reality.** Medium: 1,000–10,000 families in year 1 (≈2,000–20,000 children). Peaks are on weekday afternoons and before exams.

### Back-of-envelope sizing (Phase 3)
Sized for the top of the range (10,000 families) in exam season. Assumptions, to check in the pilot: ~1.7 children/family; ~50% of children active on an exam-season school day (~8,500, rounded up to ~10,000 for headroom), ~3,000 parents active; ~1.5 sessions per active child per day (~15,000 sessions/day); ~30 answers + ~10 other requests per session; ~30% of answers written, ~20% of those borderline → ~6% of all answers go to the LLM grader.

| Measure | Estimate | Derivation |
|---|---|---|
| Requests/day | ~660,000 | 15,000 × 40 (children) + 3,000 × 20 (parents) |
| Average requests/s | ~8 | ÷ 86,400 |
| Afternoon peak | ~50/s | ~70% of traffic falls 15:00–20:00 |
| **Burst when sessions are due** | **~200/s** | Suggested times cluster (AC-P9: last session's time, else a default such as 16:00); 30% of sessions starting in the same 15 min: 4,500 × 40 ÷ 900 s |
| Push fan-out in the burst | ~9,000 in 1–2 min | Child + parent push at the scheduled time (AC-O2) |
| LLM grading calls (primary) | ~45/s in the burst, ~90 in flight | Every written answer; 1–3 s each |
| LLM grading escalations | Share measured in the grader spike and pilot | Only when a required key point is uncertain; capped per session |
| Answers stored | ~66M/year, ~40 GB with indexes | ~180k/day averaged over the year × ~300 B |
| Mastery estimates | ~60M/year, ~6 GB | ~400k assessments/year × ~150 facts in scope |
| Content | ~9,000 pages, ~180k facts, ~450k questions; ~1 GB text with versions; ~25 GB page images | ~35 textbooks × ~250 pages |
| Egress | ≤75 GB/day worst case | 15,000 sessions × 5 MB cap (AC-G8); mostly images |

**Conclusion:** a single, well-indexed system of record on one vertically sized server carries year 1 (< ~100 GB/year, at most a few hundred writes/s). Raw load is not the risk. The risk is the burst when sessions are due, and the LLM grader inside that burst.

**First bottlenecks, in order:** (1) the session-due burst: push fan-out and many session starts at once; (2) synchronous LLM grading in the burst: provider latency, rate limits, cost; (3) the per-answer write path (save the response + update mastery), the hottest write; (4) catalogue reads for session bundles. These are immutable per version, so they cache well.

**Availability and data-safety targets (year 1):** 99.5% monthly (≤ ~3.6 h downtime), with planned maintenance outside 14:00–21:00 SAST; **RPO 15 min**; **RTO 4 h**. A single primary server with continuous backups and a tested restore meets this; no standby needed in year 1.

## Layer Map & Dependency Rule

Source-code dependencies point inward only. Nothing in an inner ring names anything in an outer ring.

| Ring (inner → outer) | Contains | May depend on |
|---|---|---|
| 1. Domain | Entities and pure policies per module (e.g. `Assessment`, `PrepPlan` with its `PrepStrategy` plug-ins, `Importance`, `Mastery`, `Marking`) | Nothing outside the domain |
| 2. Application | One use case per operation (e.g. `AddAssessment`, `RecalculateRunway`); request/response models; **ports** owned by the use case (repositories, gateways, `Clock`, event publisher) | Domain |
| 3. Adapters | **Inbound adapters** (the outside calling in): web, mobile-API-per-version and back-office endpoints with their presenters; job, event and scheduled-trigger handlers. **Outbound adapters** (use cases calling out): repository implementations; provider gateways and translators; `MediaStore`, email, push and publisher implementations | Application, Domain |
| 4. Drivers | Frameworks, the data store, provider SDKs, the job runner; the **composition root** that wires every concrete implementation | Everything |

**Data crossing boundaries.** Plain request/response models only. The data store's records, provider payloads and channel request objects never cross inward. Use cases return **message keys**, never text; presenters localise them to the account's language and brand.

**Request context.** Brand, language and actor (parent, or child on a linked device) are resolved at the edge and passed inward as plain IDs/keys.

**Between modules.** A module calls another module's published use cases, or reacts to its domain events. It never reads or writes another module's data.

**Modules = bounded contexts** (Phase 2; see below): Prep · Content · Account · Billing · Marketing · Identity & Access · Rewards · Notifications · Platform Config. The provisional Planner and Prep Engine modules from Phase 1 were merged into **Prep**. A context may be divided into **internal packages** (e.g. Marketing's Campaigns, Acquisition, Ad platforms, Reporting); a package is not a module and has no published interface of its own.

### Boundary map
| Part likely to change | Boundary | Why |
|---|---|---|
| Inbound adapters (web, mobile API v1/v2, back office) | Full: one thin inbound adapter per entry point + presenters | Three channels already; the mobile API is versioned |
| Transactional data store | Full: repository port per module | Core testable without the store; data outlives code |
| Payment provider | Full + anti-corruption translator (`BillingGateway`, webhook translator) | Unusual states and webhooks; one merchant per brand; highest vendor risk |
| Ad platform (Meta) | Full + anti-corruption translators: `AdInsightsSource` (inbound import), `ConversionSink` (outbound events), `AudienceSink` (outbound customer lists) | API versions change often; Meta's terms (ad set, fbclid, event names) must never pass into Marketing's model; a second ad platform must be an adapter, not a redesign |
| AI content provider | Full: `ContentAI` port | Models and providers change fast; expensive work |
| LLM grader | Full: `AnswerEvaluator` port with two steps | Cost cap and "close" fallback; the core engine depends on it |
| Email + push | Partial: one port per channel (`EmailSender`, `PushSender`), inside Notifications only | Simple; a new channel must not touch business rules |
| Sign-in / identity provider | Partial: the identity module exposes only `UserId` | The provider's sign-in flow stays at the edge |
| Object storage | Partial: `MediaStore` port | Used only by Content |
| Clock, scheduled triggers | Partial: `Clock` port + trigger adapter | All date logic testable |
| Brand and language | Resolved at the edge into the request context; the core sees IDs/keys only | PRD AC-B1: no code may assume a brand |
| Prep strategies | Plug-in boundary inside the core | PRD AC-E20: add strategies without changing planner, grader or runner |
| Plain reference data (school list, credit table) | Collapsed: inbound adapter → repository | No business rules to protect |

### First feature layered: "Add a test → suggest the next session"
PRD AC-P1–P4, P9–P10, C11, E13–E14, O1.

1. **Inbound adapter:** the web or mobile-API endpoint resolves the request context and builds `AddAssessmentRequest { child, actor, type, subject, date, scope (index nodes | page ranges) }`.
2. **Use case `AddAssessment` (Prep, planning module):**
   - Access (whether this actor may act for this child) is already settled by the **request-context resolver** at the edge (Phase 5, S9); the use case asks Account's published interface whether the subject is active with a confirmed textbook on the child's `LearnerProfile`.
   - **`ContentCatalogue`** (Content's published interface): scope → approved fact references with tier, weight, difficulty.
   - `Assessment` entity enforces its invariants (date today or later; scope resolves to at least one fact).
   - **`PrepPlan.plan(assessment, mastery, today)`** (Phase 5, S1): works out runway, picks the `PrepStrategy` plug-in using the child's `LearnerTuning` (internal to Prep), and suggests the next session.
   - `AssessmentRepository` saves; `Clock` supplies "today"; the domain event `AssessmentAdded` is published.
   - Returns `AssessmentPlanned { assessmentId, strategyKey, suggestedSlot, messageKeys }`.
3. **Reactions:** Notifications handles `AssessmentAdded` (actor = child) → parent alert within 5 minutes. A daily trigger invokes `RecalculateRunway`.
4. **Test seam:** steps 1–2 run in memory with fake ports and a fixed clock.

| Violation | Location | Fix | Status |
|---|---|---|---|
| _(none: greenfield)_ | | | |

## Bounded Contexts & Context Map

### Contexts and subdomain types
| Context | Owns | Subdomain |
|---|---|---|
| **Prep** | Assessments, scope, runway and strategy, portions, next-session suggestion, prep sessions, grading policy, **moderation** (moderators marking "close" answers and grader agreement samples), mastery and readiness, per-child tuning | **Core** |
| **Content** | Textbooks, index tree + curriculum cross-reference, uploads/pages, facts (paraphrases, importance, links), questions (model answer, rubric), generation runs, review gates, versions, problem reports | **Core fact model** (importance tiers, fact links, model answers, rubrics); ingestion and review workflow are supporting |
| **Account** | Accounts (the customer: holder, members with roles, the **account owner**), **parent invitations** (AC-A1c), learner profiles of Child members (name, grade, school, subjects with textbook), brand memberships (language, consent, entry point), school reference data | Supporting |
| **Billing** | **Products** and their standard fees per brand; **billing accounts** (one per account and brand: the **payment mandate**, billing day, **payment standing**); **subscriptions** (one per product, for life) and their lifecycle; charges and refunds; **offers** (discount, discount period, sign-up window, cap), membership numbers, fee reversion; publishes **Access per product**, the subscription lifecycle events and billing notices. Inventory: [BILLING-CONTEXT.md](BILLING-CONTEXT.md) | Supporting (payment processing itself is generic, behind a translation layer) |
| **Marketing** | **Marketing campaigns** per school term with phases and budgets, **partners** and landing links (codes, QR codes), **touchpoints** and attribution, ad-platform integration (spend import, conversion and lifecycle events, audiences), marketing and sales-ops reporting. Internal packages: **Campaigns**, **Acquisition**, **Ad platforms**, **Reporting** | Supporting (ad platforms are generic, behind translation layers) |
| **Identity & Access** | **Users** (sign-in identity shared across brands; a child is a User whose only sign-in method in year 1 is a linked device), identity linking, staff permissions (**content curator**, **moderator**, **system administrator**), device-link codes, linked devices. Inventory (draft): [IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) | Generic; device linking is supporting |
| **Rewards** | Credit ledger, levels, badges, cosmetics, streaks, parent reward goals | Supporting |
| **Notifications** | Alert preferences (mutes per type and channel), push and email delivery, weekly digest. Inventory: [NOTIFICATIONS-CONTEXT.md](NOTIFICATIONS-CONTEXT.md) | Generic |
| **Platform Config** | Brands, allowed and default languages, language resolution, message catalogues | Supporting |

Parent dashboard, readiness views, partner and marketing reports and content coverage are **read models** built from these contexts, not contexts of their own (Phase 4).

**Account vs User.** An **Account** is the customer: a higher-order construct whose **holder** is an individual today and may be a company later. **Users** (Identity & Access) are people; they belong to an Account as **members** with a **role** (Parent, Child; later e.g. Teacher). The word "account" means only the customer account; Identity & Access speaks of Users and identity linking.

### Context map
```
                  Platform Config  (upstream to all: brand + language lookup)
                         │
  Identity & Access ──► Account ──► Prep ◄── Content (published catalogue)
         ▲                ▲           │            │
         │             Billing        │            ├─ ACL ─► AI content provider
         │   (publishes Access +      │            └─ problem reports ◄── Prep
         │    lifecycle events)       ├─ ACL ─► LLM grading provider
         │          │   │  └─ ACL ─► payment provider
         │          │   ▼
         │          │  Marketing ── ACL ─► ad platform (Meta: insights in; events + audiences out)
         │          │   events
         └──────────┴─────────── Notifications, Rewards (react to Prep/Billing/Account events)
```

| Upstream → Downstream | Pattern | What crosses |
|---|---|---|
| Content → Prep | Open Host Service + Published Language (**content catalogue**) | Approved, live versions only: scope → fact-set resolution; fact references with their **in-scope anchors** (anchor ID, page number, index node) and **effective importance** (`effectiveImportance`, defined once in the catalogue contract), difficulty, links and lineage; live questions with their **anchor IDs**, model answer and rubric. Never pages, verbatim text, drafts or review state (PRD AC-C24) |
| Content → Prep | Domain events (Published Language) | `FactsMerged {from[], into}`, `FactSplit {from, into[]}`: Prep carries mastery over (see [Content: facts, anchors and lineage](#content-facts-anchors-and-lineage)) |
| Prep → Content | Customer–Supplier | Problem reports on a question (AC-C21) |
| Billing → all | Published Language | **Access** per account, brand and **product** (`getSubscriptionAccess(account, brand, product)`), read live for authorisation |
| Billing → Marketing (and any subscriber) | Published Language (domain events) | **Subscription lifecycle facts:** `SubscriptionStarted` (first successful payment activates it; carries fee charged, currency, offer ID if any), `SubscriptionCancelled` (with reason), `SubscriptionSuspended`, `SubscriptionReactivated`; plus `CheckoutStarted`. Each carries the **product**. The lifecycle **state machine**, payment standing, mandates and provider terms stay private to Billing |
| Billing → Notifications | Published Language (domain events) | `BillingNoticeDue { kind }`: payment overdue, suspended (with reactivation link), reactivated, cancellation confirmed, fee changing, refund issued; what to tell the parent, never the subscription's state |
| Marketing → Billing | Customer–Supplier | A landing link or code refers to an **Offer** by ID; Billing validates and applies it at checkout |
| Payment provider → Billing | Anti-Corruption Layer | Payment mandates and notifications translated into provider-neutral facts; provider terms never pass the translator |
| Marketing ↔ ad platform | Anti-Corruption Layer (both directions) | **In:** spend and results per ad translated into `AdSpend` records. **Out:** Billing lifecycle facts → conversion events (`SubscriptionStarted` → `Subscribe`; cancelled, suspended, reactivated → custom events of the same name); audience segments → hashed Parent-user emails. Meta's terms never pass the translators |
| Account → Marketing | Customer–Supplier | Parent-role members' `UserId`s per account; Marketing fetches emails from Identity & Access for audience uploads only, hashed in the adapter |
| AI content provider → Content | Anti-Corruption Layer | Page reading, extraction, generation results as Content drafts |
| LLM grading provider → Prep | Anti-Corruption Layer | Judgements per rubric key point (met / missed / uncertain), misconceptions found, confidence; `Marking` decides the Verdict |
| Notifications → Billing | Published Language (one domain event) | `FeeChangeNoticeOutcome`: whether and when a fee change email was accepted, or that it wasn't delivered. The new fee needs this proof (AC-A39) |
| Identity & Access → Account, Prep, Rewards, Notifications, Marketing | Customer–Supplier | `UserId`, `DeviceId`; an authenticated actor; a User's email for Notifications and Marketing audience uploads |
| Account → Prep, Rewards, Notifications | Customer–Supplier | Members and roles; a Child member's grade and active subjects with textbook; account language per brand |
| Prep → Notifications, Rewards | Domain events (Published Language) | `AssessmentAdded`, `AssessmentChanged` (with actor), `SessionScheduled`, `SessionMissed`, `SessionCompleted`, `PortionCompleted`, `StrategySwitched`, `ResultRecorded` |
| Account → all | Domain event | `AccountErasureDue { deletionId, account, brand, children, usersToErase, membersLeavingBrand, finalDelivery }`: every context erases its own data (AC-A16–A17); Account works out which Users belong to no other account or brand, so Identity & Access needn't know accounts; Marketing also removes the account's users from every uploaded audience |
| Platform Config → all | Open Host Service; downstream conformist | Brand record, allowed/default languages, message lookup |

### Aggregates and invariants
Other aggregates are referenced by ID only; consistency between aggregates is eventual.

| Context | Aggregate (root) | Invariants |
|---|---|---|
| Prep | **Assessment** | Holds the scope as selected plus the resolved fact set; exactly one active strategy, with history (parent's choice beats child's); portions are ordered and cover the scope; at most **one** suggested next session; after the date it stops suggesting and accepts one **Result** |
| Prep | **PrepSession** | Scheduled → Started → Completed, or **Missed** 2 h after the scheduled time; holds its responses; LLM grading spend within the per-session cost cap |
| Prep | **AssessmentMastery** | One estimate per fact per assessment, never carried over to another assessment; changes only through graded responses, or through **fact lineage** (a split fact's children inherit its estimate; a merged fact takes the **lower** of its parents' estimates); a **Close** Verdict is neutral (no change; the fact is asked again later); an elaborating fact is drilled only after its keyword is mastered, **when the keyword fact is in the assessment's fact set**. Kept apart from Assessment because it is written on every answer |
| Prep | **LearnerTuning** | One per child: strategy cut-offs and portion sizes |
| Content | **Series** (reeks) | A named series of textbooks as parents know it (e.g. Platinum, Kollig, Via Afrika); unique name; spans grades, subjects and languages. Slaag does not record the publisher |
| Content | **Textbook** | Belongs to exactly one **Series**; index tree confirmed once; **covers all its editions** (a materially different edition becomes a separate textbook); openness **open / closed** |
| Content | **Standard** | A curriculum or industry standard (e.g. CAPS); its own level names and **mapping depth**; nodes with stable IDs; no versions (a revision that matters becomes a separate standard) |
| Content | **Exhibit** | A diagram, table, graph or photo cropped from a source page region, **linked to the facts** it illustrates (not a fact itself); shown to learners only if its source is open or it has an approved **open alternative** |
| Content | **BrandContentLicence** | Which sources (textbooks, standards) a brand offers; licences may overlap between brands |
| Content | **Page** | Identified by (source document, **edition label**, printed page number); each upload of it creates a **PageVersion** with its own pipeline state (see [Content: ingestion pipeline](#content-ingestion-pipeline)); a newer version supersedes the old one, and each anchor on the old version is re-matched to the new one (lightweight review, keeping its `AnchorId`) or left for a curator to resolve |
| Content | **Fact** | Stable `FactId`; the **fact core**: one canonical statement, 1–2 paraphrases, type, key terms; versioned and reviewed on its own, independently of its anchors; its typed links live in a separate `FactLinkSet`; a merge or split creates new `FactId`s and records lineage, and a merged fact keeps every anchor of the facts it replaces; only approved facts feed generation; created only by approving a `FactCandidate` |
| Content | **SourceAnchor** | Its own aggregate, referencing one `FactId`; stable `AnchorId`; source document, page version, section, region, verbatim text, index and CAPS references, position type, signal, **tier and weight**; versioned and reviewed on its own, so one source can go live while another is still in review; re-anchoring, importance edits and region corrections create new anchor versions. A fact with no live anchor is in no scope |
| Content | **FactCandidate** | Extraction output, reviewed at Gate 1; has no `FactId`. Carries a proposed statement, paraphrases, anchor (source, verbatim text, position type, signal, importance) and links, plus the reconciliation proposal (new fact / re-anchor an existing anchor / additional anchor on an existing fact). Resolved exactly once: approved as a new `Fact`, accepted as a match (anchor added to or moved on the existing fact), combined with other candidates, or rejected |
| Content | **Question** | Records the **anchor(s)** it was written from; **live only while** its own approved version, the live core of each of its facts and **the anchors it was written from** are live (anchors in other sources don't matter); can't go live without an approved model answer and rubric, versioned together; ≥3 open problem reports hide it; re-pointed to the new fact and sent back through Gate 2 when its fact is merged or split |
| Content | **FactLinkSet** | One per fact: its outgoing typed links (elaborates / part of with a position / related) to other facts by `FactId`; versioned and lightly reviewed as one item, apart from the fact core and anchors; no "duplicates" link (a restatement is another anchor on the same fact). A link is live only while both its facts are live (computed) |
| Content | **GenerationRun** | Started only by a curator; a **fact selection** across any source documents (ready for questions, approved since, by structure, hand-picked); mode **generate more** or **regenerate**; options; urgency (batch or real time); logs who, when, selection, options, counts created / dropped as duplicate / dropped as invalid, model, prompt version, cost |
| Content | **ReviewBatch** | One per **generation run and source document**: that run's mechanical-type questions for that source; 10% sample **rounded up, at least 5** (a batch of 5 or fewer is reviewed in full), ≥95% pass → every question in the batch approved whole (question, model answer, rubric), otherwise review the whole batch; none of them go live until the batch passes |
| Billing | **Subscription** | One per billing account and **product**, for life (reactivation reuses it); status Pending → Active → Cancelling → Cancelled, Active ⇄ Suspended; Access only while Active or Cancelling; at most one offer discount per account, brand and product; fee history; publishes `SubscriptionStarted` **exactly once** (first activation) and `SubscriptionReactivated` (never a second `SubscriptionStarted`) for later activations |
| Billing | **BillingAccount** | One per account and brand; **at most one live payment mandate**, past mandates kept; **payment standing** Good → Overdue → Suspended (first vs final failure, AC-A14/A15); each payment fact applied exactly once and late facts never move it to a wrong state; at most one overdue and one suspension notice per failure episode; pending amount change |
| Billing | **Charge** | One per provider payment; append-only; one line per subscription, lines add up to the amount; refunds never exceed it |
| Billing | **Product** | One per offering and brand (year 1: Prep); standard fee history; a new fee takes effect only on a billing date at least 30 days after it is scheduled |
| Billing | **Offer** | Discount (percentage or rand amount), discount period, sign-up window and cap; optionally tied to a Partner (by ID); pausing or ending stops new sign-ups only |
| Marketing | **MarketingCampaign** | One per brand and school term; ordered **phases** (holiday, warm-up, base, ramp, push) with date ranges that don't overlap and a planned budget each; key messages; channels |
| Marketing | **Partner** | Belongs to one brand; recorded permission to use its name and logo; optional membership-number format |
| Marketing | **LandingLink** | A trackable entry point (URL with tags, code, QR) belonging to a campaign and/or partner; may refer to an Offer by ID; stable once published |
| Marketing | **Touchpoint** | One recorded arrival: landing link or UTM tags, ad click ID, landing page, time; linked to a `BrandMembership` by ID at sign-up, never changed afterwards |
| Marketing | **AdSpend** | One per ad-platform ad per day: spend, impressions, clicks, platform-reported results; written only by the import, idempotent by (platform, ad, day) |
| Account | **Account** | One **holder** (an individual today; an organisation later); at least one member with the Parent role; **at most 3 members with the Child role** |
| Account | **LearnerProfile** | One per Child member: grade, school, subjects; a subject is active only with a confirmed textbook. Kept apart from Account so school edits don't serialize the whole account |
| Account | **BrandMembership** | Language within the brand's allowed languages; consent timestamp recorded (POPIA, processing children's data) |
| Identity | **User** | One User per verified email, whatever the sign-in method; a Child user holds only the sign-in methods the child sign-in policy allows (year 1: linked devices) and otherwise acts only through a parent's app |
| Identity | **DeviceLinkCode** | Single use, one child, valid 15 minutes; at most one live per child and brand; cancelled when the child is removed or the account deleted. Redeeming it and creating the LinkedDevice is **one transaction** (an exception to one aggregate per transaction) |
| Identity | **LinkedDevice** | A **sign-in method of one child User** on one device and brand: holds the public half of a non-exportable **device key**; each background sign-in signed with it yields a **30-minute access token**; once revoked, it can't obtain a new access token, so it stops working within 30 minutes |
| Rewards | **CreditLedger** | One per child; credits only from credit-table activities |
| Rewards | **Streak**, **RewardGoal** | One streak per child; goal progress derived from the ledger |

## Domain Glossary (Ubiquitous Language)
| Term | Meaning | Code name |
|---|---|---|
| Assessment | A test or exam a child prepares for: type, subject, date, scope | `Assessment` |
| Scope | What the user selected for an assessment: index nodes or page ranges | `Scope` |
| Fact set | The approved facts a scope resolves to | `FactSet` |
| Fact | A small, self-contained statement of one idea, held as one canonical statement and found in one or more sources; the unit of mastery | `Fact` (Content), `FactRef` (Prep) |
| Series (reeks) | A named series of textbooks as parents know it, e.g. Platinum, Kollig, Via Afrika; every textbook belongs to one. Used to filter and to help parents find their child's book. Publishers are not modelled | `Series`, `SeriesId` |
| Canonical statement | The fact's one authoritative wording, normally its primary anchor's verbatim text | `canonicalStatement` |
| Source anchor | Where a fact appears: source document (with its metadata), page version, section and page region, with the verbatim text there, index node, CAPS node, position type, importance signal and importance | `SourceAnchor`, `AnchorId` |
| Re-anchoring | Matching an existing anchor to a replaced page version, or adding an anchor in another source; reviewed lightly | `reanchor()` |
| Fact lineage | Which retired facts a fact was merged or split from | `FactLineage` |
| Effective importance | The importance of a fact within a scope: its strongest anchor in scope, or the strongest anchor of a preferred type | `effectiveImportance()` |
| Anchor preference | An optional filter on anchor types for a prep or generation run (e.g. keywords only) | `AnchorPreference` |
| Paraphrase | One of 1–2 restatements of a fact that keep its key terms | `Paraphrase` |
| Importance tier / weight | Core, Supporting or Peripheral, plus a weight within the tier; held **per anchor** | `ImportanceTier`, `weight` |
| Fact link | A typed relation between facts, independent of any source: elaborates (adds detail to a keyword fact's concept), part of (with a position), related. Restatements are anchors, not links | `FactLink`, `FactLinkSet` |
| Version state | Draft → In review → Approved (live) → Superseded, or Rejected; per version | `VersionState` |
| Hold | A reason an item is kept out of the catalogue (≥3 problem reports; material edit awaiting Gate 2) | `Hold` |
| Fact candidate | A draft fact from extraction, awaiting Gate 1; has no fact ID until approved | `FactCandidate` |
| Fact core | A fact's statement, paraphrases, type and key terms; versioned apart from its anchors | `FactCore` |
| Minor / material edit | How an approved fact-core edit affects its questions: minor keeps them live (queued for Gate 2), material takes them out until Gate 2 | `EditImpact` |
| Question | An item generated from fact(s) and written from specific anchor(s), with a model answer and rubric | `Question` (Content), `LiveQuestion` (Prep) |
| Model answer | The answer written only from the source fact(s), shown after answering | `ModelAnswer` |
| Rubric | Criteria defining Correct / Partial / Incorrect for a question | `Rubric` |
| Verdict | The grader's outcome for one answer: Correct, Partial, Incorrect or Close (undecided) | `Verdict` |
| Mark (verb) | What the grader does to an answer | `mark()` |
| Result | After the test date: the child's rating (tough / ok / good) and optional score | `Result` |
| Grade | The child's school grade (4–7) only | `Grade` |
| Mastery | Estimate that a child knows one fact, per assessment | `Mastery` |
| Readiness | Importance-weighted mastery of an assessment's Core facts | `Readiness` |
| Runway | Prep days remaining ÷ importance- and difficulty-weighted scope size; never shown to users | `Runway` |
| Strategy | How to prepare: Incremental, Standard or Last-minute | `PrepStrategy` |
| Portion | An ordered slice of the scope under Incremental, with a study-by date | `Portion` |
| Session | A prep session only (diagnostic, system, ad-hoc, last-minute, portion, cumulative review) | `PrepSession` |
| Missed session | A scheduled session not started within 2 hours | `SessionMissed` |
| User | A person known to the system (Identity & Access): a parent, a child or a staff member. Every request is signed in as a User through one of its sign-in methods | `User`, `UserId` |
| Account | The customer: holder plus members with roles; owns brand memberships and subscriptions. Never used for a sign-in identity | `Account`, `AccountId` |
| Account holder | Who the account belongs to: an individual today, an organisation later | `AccountHolder` |
| Member / role | A User in an Account with a role: **Parent** (manages and pays) or **Child** (the learner); later e.g. Teacher | `Member`, `MemberRole` |
| Child | A User with the Child role; in Prep, the learner | `UserId` (role Child) |
| Learner profile | A Child member's grade, school and subjects with textbooks | `LearnerProfile` |
| Subscription | An account's paid plan for one **product** under one brand, with its lifecycle; one for life (Billing only) | `Subscription` |
| Sign-up | The first successful payment that activates a subscription; the campaign's unit of success | `SubscriptionStarted` |
| Subscription lifecycle events | Billing's published facts: started, cancelled, suspended, reactivated; the state machine itself stays private | `SubscriptionStarted`, `SubscriptionCancelled`, `SubscriptionSuspended`, `SubscriptionReactivated` |
| Payment mandate | One standing authority at the payment provider to charge the card each month (card, billing day, recurring amount), created by one successful checkout; replaced on reactivation. Provider tokens only inside the translation layer | `PaymentMandate` |
| Billing account | Who pays and how, per account and brand: the live payment mandate, billing day and payment standing; collects every subscription of that account and brand in one charge | `BillingAccount` |
| Payment standing | Whether the billing account is paying: Good, Overdue (a collection failed; access continues) or Suspended (the provider stopped collecting; access blocked). Billing only | `PaymentStanding` |
| Product | Something an account can subscribe to under a brand, with a standard fee (year 1: Prep) | `Product`, `ProductId` |
| Charge | One collection from a payment mandate, with one line per subscription | `Charge`, `ChargeLine` |
| Access | Whether an account may use a product under a brand (its subscription is Active or Cancelling); read live for authorisation | `Access` |
| Brand | A configuration record for one branded offering | `Brand` |
| Brand membership | An account's relationship with one brand: language, consent, entry point; its billing account and subscriptions hang off it in Billing | `BrandMembership` |
| Offer | A discount for sign-ups in a window: discount, discount period, cap; optionally for a partner's members (Billing) | `Offer` |
| Partner | An organisation whose members may get an Offer; never a brand (Marketing) | `Partner` |
| Marketing campaign | One school term's marketing: phases, budget per phase, key messages, channels. Never an ad-platform campaign and never an offer | `MarketingCampaign` |
| Phase | A slice of a marketing campaign with its own intensity and call to action: holiday, warm-up, base, ramp, push | `CampaignPhase` |
| Landing link | A trackable entry point (tagged URL, code, QR) for a campaign or partner | `LandingLink` |
| Touchpoint | One recorded arrival through a landing link, tags or ad click, linked to a brand membership at sign-up | `Touchpoint` |
| Ad campaign / ad set / ad | The ad platform's own objects; only inside the Ad platforms translators and Reporting read models | `AdRef` |
| Ad spend | Imported spend and results per ad per day | `AdSpend` |
| Audience segment | A set of Parent users defined by subscription status (active, cancelled, suspended) for upload to an ad platform | `AudienceSegment` |
| Device link | Authorising a device for one child with a one-time code or QR | `DeviceLinkCode`, `LinkedDevice` |
| Sign-in method | How a User proves who they are: password, Google, or (children) a linked device. Says nothing about what the User may do | `SignInMethod` |
| Device key | Non-exportable key pair a linked device creates; it signs the child in in the background, and the server keeps only the public key | `DeviceKey` |
| Access token | Short-lived (30 min) proof that a linked device may act for its child; verified without a store lookup | `DeviceAccessToken` |
| Sign-in | A parent authenticating; never called a "session" | `SignIn` |

## Data & Consistency Decisions

### Ownership and logical data shape
One system of record, **partitioned logically by context**. Each context owns its part: no context writes another's data, and write paths never join across contexts. Only the read models below may read across contexts.

**One PostgreSQL schema per context.** Each bounded context's tables live in its own schema (`content`, `prep`, `account`, `identity`, … one per context), plus `system` and `pgboss`. **`system`** holds cross-cutting technical tables that belong to no business context: the outbox, usage limits, and later generic modules (for example an audit log of staff actions, idempotency keys). Business data never goes there, even if it feels technical (Content's `transition_log` and `eval_runs` stay in `content`), and logs, traces and metrics go to the monitoring service, not the database. `pgboss` is managed by the job-queue library. Modules inside a context share its schema. Table names carry no context prefix (`content.facts`), and Drizzle declares every table in its schema (`pgSchema`), so names are always schema-qualified. References between contexts are IDs without foreign keys; foreign keys are used inside a schema. Enforcement is by code today (only a context's outbound adapters import its schema files; dependency lint in CI) with the app connecting as one database user. Each context also gets its own database role, created from day one but not yet used for connections, so database-level enforcement (each context's adapters connect as a role that can write only its own schema) can be switched on later without moving tables. **Ownership versus grants (2026-12-26):** the role that runs migrations owns every schema and table; each context's role (`slaag_content`, `slaag_identity`, …) owns nothing and only receives grants on its own schema plus the `system` rows it writes. When these roles are switched on for connections, two shared processes need a role of their own as well: pg-boss (it uses its own connection and needs rights on `pgboss`) and the outbox relay (it reads and updates `system.outbox`, beyond the insert-only grant a context role has).

**Relational by default; JSONB in three places.** Data is in typed columns (arrays where natural, one row per link). `jsonb` is used only for (1) bodies whose shape varies by type and are always read whole, such as a question's prompt, options, model answer and rubric; (2) read-model snapshots, such as the live catalogue's `LiveQuestion` (not `FactRef`: effective importance depends on the scope, so the catalogue keeps one row per live anchor instead; design review R3, 2026-12-10); (3) AI records (raw outputs, proposal and provenance details), with filtered fields kept as columns. Each `jsonb` value carries a format version and is validated with Zod in the repository mapper.

| Context | Logical shape (by access pattern) | Notes |
|---|---|---|
| Identity & Access | Relational: users, sign-in methods, linked devices, link codes | Unique on normalised email |
| Account | Relational: account → members (user, role); learner profile → subject enrolments; account × brand memberships | Children shared across brands |
| Billing | Relational: products and fee history; billing accounts with their payment mandates; subscriptions; offers. **Append-only** status, standing, fee and discount histories and **charges with lines and refunds**; an **inbox of payment notifications** for deduplication. Provider tokens only in the adapter's mapping table | AC-A26, A37; charges kept after account deletion for the financial-records period |
| Marketing | Relational: campaigns → phases; partners, landing links; **append-only touchpoints**; **ad spend per ad per day** (idempotent import); an **outbox of ad-platform deliveries** (event ID = source domain event ID) | Ad-platform IDs live only in the adapter's mapping table |
| Content | Relational + **trees** (index tree) + **shallow typed links** (one hop; no graph store needed); **append-only versions**, published versions immutable | Longest-lived, most valuable data; not hard-deleted except for legal reasons |
| Prep | `Assessment` as a self-contained aggregate (scope, portions, strategy history); **append-only response log** per session; **mastery** keyed by (assessment, fact), updated per answer | Hottest writes |
| Rewards | **Append-only credit ledger**; balance derived | |
| Notifications | Preferences + delivery log | |
| Platform Config | Small, read-mostly configuration | Cached |

**Traceability:** every learner response records the exact **question version and rubric version** used (AC-C22; grader-vs-moderator agreement, AC-E9).

### Fact set of an assessment: re-resolved live
The `Assessment` keeps the scope as selected. Its fact set is re-resolved from the **current published catalogue** each time a session is planned. Mastery is keyed by a **fact ID that is stable across versions and re-anchoring**: an edited or re-anchored fact keeps its mastery; a split or merged fact gets new IDs and **carries its mastery over** (children of a split inherit the parent's estimate; a merged fact takes the lower of its parents' estimates); a removed fact drops out; a newly approved fact enters as unmastered (AC-C28, AC-C29, AC-P12).

### Content: facts, anchors and lineage
Adopted 2026-11-22.

```
Fact (aggregate; stable FactId; merge or split creates new IDs and records lineage)
 ├─ core: canonical statement, 1–2 paraphrases, type, key terms   (versioned)
 ├─ links
 └─ lineage: mergedFrom[] / splitFrom (retired FactIds)

SourceAnchor (aggregate; stable AnchorId; references one FactId; versioned)
      ├─ source: source document (+ metadata), page version, section, page region
      ├─ verbatim text as it appears there
      ├─ index node + CAPS cross-reference
      ├─ position type + importance signal
      └─ importance: tier + weight
```

- **A fact doesn't belong to a page; its anchors do.** Scope resolution goes scope → anchors on those pages or index nodes → their facts. Traceability (AC-C22) goes question → anchor(s) → fact → page version → upload → source document.
- **Fact candidates:** extraction never creates facts. It creates `FactCandidate`s, and Gate 1 resolves each one: approve as a new fact (mints a `FactId`), accept the proposed match (re-anchor or additional anchor on an existing fact), combine with other candidates, or reject. Rejected candidates never get a `FactId`, and combining candidates is not a merge (no lineage, no mastery). Paraphrases live inside the `Fact`, reviewed and versioned with it.
- **Two aggregates, two version streams:** the fact core and each anchor are versioned and reviewed independently. What is live for a fact is its live core version plus its live anchors. A draft never takes a live version offline: the previous approved version stays live until a new one is approved; only retiring or hiding removes it.
- **What a candidate matched to an existing fact can propose:** a new or moved anchor (light review: verbatim text, region, index node, importance); a change to the fact core (full Gate 1); or, unmatched, a new fact (full Gate 1).
- **Question live rule:** a question is live while its own approved version, the live core of each of its facts and the anchors it was written from are live. Work on another source never takes it offline.
- **Minor vs material fact-core edits:** whoever approves a fact-core edit marks it **minor** (its questions stay live and are queued for Gate 2) or **material** (its questions come out of the catalogue until Gate 2 clears them).
- **Links describe knowledge, not layout:** all link types are between facts and hold in every source. Page layout (body text repeating a margin keyword) is only the extraction signal for proposing *elaborates*. How a source presents a fact (e.g. as a margin keyword) lives on its anchor. Prep applies the elaborates gate only when the keyword fact is in the assessment's fact set.
- **No "duplicates" link:** where the same knowledge appears twice, it is one fact with two anchors.
- **Publishing is per item:** a fact, question or edit goes live as soon as its version is approved; there are no catalogue releases. Prep sees it from the next session plan; caches stay keyed by item version.
- **Page replaced:** extraction of the new page produces candidates; reconciliation (AI proposes; the independent AI check confirms under AI review, a curator under curator review or when the check is doubtful) matches each to an existing anchor, which moves to the new page version and keeps its `AnchorId` and `FactId`. This **re-anchoring** gets a lightweight "confirm match" review; a changed canonical statement goes through full Gate 1, and its questions through Gate 2. Unmatched candidates become new facts; an old anchor with no match is resolved by a curator (retire it, or re-anchor elsewhere); a fact left with no anchor is retired.
- **Additional source:** a new anchor is attached to the existing fact instead of creating a second fact (lightweight review).
- **Merge:** creates a new `FactId` that takes over **every anchor** of the merged facts; the old facts are retired with `mergedInto`. A merge or split counts as a **material** edit by default (its questions are held until Gate 2), unless the curator marks it minor. **Split:** creates new `FactId`s; the curator assigns or divides the anchors. Both publish lineage events, and the catalogue exposes lineage as the source of truth if an event is missed.
- **Mastery carry-over** (owned by `Mastery` in Prep, idempotent, for every active assessment holding the old facts): a split fact's children **inherit** its estimate; a merged fact takes the **lower** of its parents' estimates.
- **Effective importance** is defined once, in the catalogue's published contract: `effectiveImportance(fact, scope, anchorPreference?) → { anchor, tier, weight }`. With no preference, the **strongest anchor in scope** wins; with a preference (e.g. margin keywords only), the strongest anchor of that type wins, and a fact with no such anchor in scope drops out. Content uses it for generation defaults (AC-C13); Prep uses it for prep plans.
- **Questions record the anchor(s) they were written from.** Prep only uses questions whose anchors are in the source document the child is enrolled with for that subject. When a fact is merged or split, its questions are re-pointed to the new fact **in the same transaction**, as new question versions: approved automatically if the change is minor (they never stop being live), otherwise back through Gate 2 (design review R6, 2026-12-10).
- **Merge and split rewire links:** a merged fact takes the links of every merged fact, re-pointed to its new ID, and links between the merged facts are dropped; on a split, the curator assigns each link to one of the new facts.
- **Coverage** includes, per source document, the facts in scope that have **no live question anchored in that document**; generation for that document closes the gap.

### Content: standards, editions, exhibits and brand licensing
Adopted 2026-11-23.

**Standards.** A *standard* is a curriculum or industry standard for a knowledge area: CAPS first; Cambridge, IEB or industry standards later. "CAPS reference" is generalised to **standard references** everywhere.
```
Standard            e.g. CAPS; openness; level names; mapping depth
 └─ StandardNode    stable ID (language-independent); level; title, description and
                    content items **per language**; optional metadata
                    (e.g. teaching time, assessment weighting); children
```
- **Each standard defines its own levels and mapping depth** (an attribute set when the standard is created): how deep textbooks are mapped to it. CAPS: about 4–5 levels, e.g. *subject > grade > term/theme > topic > subtopic*. Extraction goes **down to content items where the document lists them**, stored on the deepest node.
- **One language-independent node, text per language.** Each language's document (e.g. CAPS Natuurwetenskappe in Afrikaans and Natural Sciences in English) is a source for the **same** nodes: the first document creates them; a later language's document is **matched** to existing nodes (AI proposes, curator confirms) and adds its language's text. Afrikaans and English textbooks then map to the same nodes.
- **A module inside the Content context** for now; it can be published or split out if another context needs it.
- **No versions.** A revision different enough to matter is registered as a separate standard.
- **Standard documents are a source type** and go through the same intake, rendering, reading, retries and provenance as textbooks. DBE publishes CAPS as born-digital PDFs of about 100 pages, one per **phase × subject × language** (e.g. Intermediate Phase Natuurwetenskappe en Tegnologie, Afrikaans); several documents build up one standard. Extraction proposes **standard node candidates** (the tree and each node's content) instead of fact candidates; a curator confirms or corrects the structure against the document.
- **Mapping:** a textbook's index node maps to one or more standard nodes, possibly in several standards; an anchor takes its standard references from its index node unless overridden. Fact reconciliation shortlists facts under the **same standard node at the mapping depth** (previously "same CAPS subtopic").

**Editions.** A textbook covers all its editions; parents never choose an edition. Small differences between editions are accepted (a fact may have an anchor in one edition only; every child enrolled in the textbook gets it). A materially different edition is registered as a separate textbook.

**Openness and exhibits.** Every source is **open** (Slaag may show its material) or **closed** (copyrighted; not shown to learners), set by the curator.
- Diagrams, tables, graphs and photos cropped during reading are **exhibits**, linked to the facts they illustrate; they are not facts. Each exhibit has a **type**: diagram, table, chart/graph, map, photo, illustration, timeline, or **other** (catch-all).
- **Openness also governs the verbatim question basis:** questions and model answers may use an anchor's verbatim text only when its source is **open**; closed sources always use paraphrases.
- An exhibit from a **closed** source is never shown to learners. A curator can upload an **open alternative** (Slaag's own version) in the back office, linked to the original exhibit, versioned and reviewed. Learners only see exhibits from open sources or approved open alternatives.

**Brand content licensing.** A `BrandContentLicence` lists which sources each brand offers; licences may overlap. The catalogue filters every query by the request's brand, and Account's textbook list for enrolment is filtered the same way. Managed in the back office.

### Content: ingestion pipeline
Adopted 2026-11-22. Everything from upload to Gate 1 runs **automatically**; only question generation is curator-initiated (AC-C12).

```
0. Textbook setup   RegisterSourceDocument → UploadTableOfContents
                    → [AI] ProposeIndexTree (+ CAPS mapping) → ConfirmIndexTree
1. Intake           RegisterUpload(sourceFileId, revision, tags) → RenderPages
2. Reading          [AI] ReadPage → layout blocks + printed page number(s) + quality
3. Quality & place  PageQualityPolicy → Read | FlaggedForRephoto;  page number → index node
4. Extraction       [AI] ExtractCandidates → FactCandidates (anchor, importance signal, links)
5. Reconciliation   [search + AI] ProposeMatches → new / re-anchor / additional anchor
6. Gate 1           Review & Versioning
```

**PageVersion states**
```
Registered → Rendered → Reading → Read ─┬→ Extracting → Extracted → Reconciled → InReview → Resolved
                                        └→ FlaggedForRephoto (blur, skew, glare, cut-off)
any step → Failed (retried with backoff; after N attempts, a curator alert)
newer PageVersion of the same page → Superseded, only once the newer one has passed quality and been extracted (unfinished AI work discarded)
```
Placement is **not** one of these states: each page version has a separate placement status keyed to an index-tree revision (Content design review R9, 2026-12-10). Page versions created from a PDF have no page number until reading finds it, then claim their page (R8).

- **Intake** reads each PDF from Google Drive, which is the only store of original PDFs; it records the file ID and a SHA-256 checksum and is idempotent on both. Drive's revision history is never relied on: a registered PDF is never overwritten or deleted, a correction is a new file, and a checksum mismatch is flagged (design review R25). Pages are rendered to images in `MediaStore` (content-hashed) for reviewers and diagram crops; the AI reads the **original PDF pages**.
- **Page identity:** (textbook, **edition label**, printed page number). Each upload carries an optional, curator-only **edition label** (never shown to parents); uploads without one belong to the textbook's **main edition**. Facts from every edition merge into the same facts as extra anchors. Parents' **page-range** scopes resolve against the main edition; index-node scopes don't depend on page numbers. Reading detects the printed page number(s). A photo of a **spread** is split into two page versions; a page whose number is unclear goes to a curator **"assign page number"** queue.
- **Index tree not a gate:** pages are read, extracted and reconciled before the index tree is confirmed. `IndexTreeConfirmed` (and every later tree correction), and each newly claimed page when the tree is already confirmed, trigger **`PlacePages`** against the current tree revision (stale results discarded; manual placements locked): page → index node from the tree's page ranges; anchor → index node from its page and region, splitting a page at the headings captured during reading when a subtopic changes mid-page (an anchor spanning two pages goes by its start); the anchor's CAPS cross-reference comes from its node unless a curator set one. Placement creates a new anchor version that is **auto-approved** (derived from a confirmed tree), or fills in a draft anchor. Unclear cases (no heading to split on, an anchor between nodes) and pages outside every range go to a curator **"unplaced"** queue, counted in coverage. **Anchors can go live before they are placed:** page-range scopes include them at once, index-node scopes once placed; Prep picks this up at the next session plan.
- **Extraction** runs per page with the neighbouring pages' transcripts as context; an anchor's region may span **two consecutive pages**.
- **Reconciliation** looks for a match first among the anchors on the superseded version of the same page, then among existing facts in the **same language and subject, across all grades**. No vector index: the search is narrowed to a **shortlist** (the old page version's anchors; then facts mapped to the **same standard node at the standard's mapping depth** (e.g. CAPS subtopic) as the candidate, trimmed by plain text search on key terms when a subtopic is large), and **one cheap-model `MatchJudgement` per page** compares the page's candidates with their shortlists, proposing new / same as fact X / same with a core change. Facts mapped to different CAPS subtopics are not compared; a duplicate that slips through is fixed later by a merge. A curator always confirms at Gate 1.
- **`ContentAI` port:** `submit(task, urgency) → TaskRef` and `collect() → [(TaskRef, Done(result) | Failed(reason))]`, for `IndexProposal`, `PageReading`, `CandidateExtraction`, `MatchJudgement`, `QuestionGeneration`, `ModelAnswerCheck`, `DuplicateQuestionCheck`. The adapter picks batch or real-time from `urgency`, batches tasks, and translates results into Content types; prompts and provider IDs stay inside it.
- **Out-of-order results:** a collector job hands each result to its `Record…` use case. Each page version advances independently; recording is idempotent per (page version, task kind, attempt); results for a superseded page version are ignored.
- **Provenance:** every AI output records model, prompt version and cost, so pages can be re-extracted with better prompts (through the same reconciliation path) and cost is known per textbook.
- **Failures and retries** (settings with decided defaults in one `ContentSettings`):
  - **Steps with no AI cost** (fetch source, render, quality check, placement, shortlist search): retried automatically, 3 attempts (1 min → 10 min → 1 h), then `Failed` with an alert.
  - **AI steps, transient failures that are usually not charged** (network error, rate limit, provider overloaded, expired batch request): a small number of automatic retries, which a setting can switch off.
  - **AI steps, charged bad output** (invalid schema, cut-off answer): **no automatic retry**; the page version goes to `Failed` with the reason and the provider's message.
  - **Content problems** (blur, skew) are never retried: the page is flagged for re-photographing.
  - **Systemic protection:** when failures pass a threshold within one source document's upload or run (default: 5 in a row), the pipeline **pauses** for that source and alerts the curator, instead of spending more.
  - **Manual retry** per page or in bulk (e.g. all failed pages of an upload), showing the **estimated cost before confirming**; a paused source is resumed by a curator after investigation.

### Content: question generation
Adopted 2026-11-23. Generation is decoupled from uploads: a run selects **approved facts**, however and whenever they were approved.

```
StartGenerationRun(selection, mode, options, urgency)        ← curator only (AC-C12)
  → resolve: approved facts with live anchors in the selected sources
  → defaults: effectiveImportance + fact type → GenerationDefaultsPolicy
  → curator overrides (counts per fact, types, basis, anchor preference)
  → [AI] QuestionGeneration tasks via ContentAI (Batch API for large runs, real time for small or urgent ones)
  → RecordGeneratedQuestions: validate → model-answer check → derive mechanical rubrics → duplicate check
  → draft Questions → Gate 2 (judgement types: full queue; mechanical: the run's ReviewBatch per source document)
```

- **Fact selection** (any source documents): **ready for questions** (approved facts with a live anchor that has no questions yet), **approved since** a date or the last run, **by structure** (source documents, index nodes, page ranges), or **hand-picked**. Facts still in Gate 1 are skipped and picked up by a later run.
- **Per anchor:** questions are written from anchors, so a fact with anchors in two selected sources gets questions for each.
- **Units:** single facts (definitions, multiple choice, true/false, fill in the blank, "why"); **fact groups** for ordering and missing-step questions (one *part of* group) and paragraph questions (several linked facts). Every fact in a group needs a live anchor in the same source.
- **Basis:** paraphrase (default) or **verbatim, meaning the anchor's verbatim text** (the wording in that textbook), not the canonical statement. Verbatim is allowed **only for anchors in open sources**.
- **Draft question** carries type, proposed difficulty, fact IDs, **anchor IDs**, basis, model answer citing its facts, and rubric in the catalogue contract's format.
- **Checks:** schema validation; a second AI pass checks **every** model answer contains nothing beyond its source facts (AC-C15a), failures dropped and counted; **mechanical rubrics are derived by code** from the question (correct option, sequence, blank, partial credit for ordering), never written by the AI.
- **Duplicates:** existing questions on the same facts, **including rejected ones**, are sent to the AI as "avoid these"; afterwards **one cheap-model `DuplicateQuestionCheck` per fact per run** compares the new drafts with that fact's existing questions and drops anything too close, logging it. No vector index is used.
- **Modes:** **generate more** keeps existing questions and adds new ones (AC-C16); **regenerate** creates new drafts for the selected facts and **retires the old questions only once their replacements pass Gate 2**, so a fact is never left without live questions (use after a material edit, a better prompt or a rubric format change).

### Content: the live catalogue
Adopted 2026-11-23. Content is **ready for consumption** when it is in the live catalogue.

- **A stored projection** (read model) inside Content, **updated in the same transaction** as every change that affects liveness (approvals, holds, releases, retirements, merges and splits, brand licence, source openness and exhibit changes; design review R4, 2026-12-10), and rebuildable from scratch. It **stores liveness**: on every change, the dependent items are recalculated, so Prep reads a plain live set.
- **Liveness rules:** a fact is live while its core version is approved and it is not held or retired; an anchor while its own version is approved and its fact is live; a link while both its facts are live; a question while its own approved version is not held or retired, its facts' cores are live and the anchors it was written from are live.
- **Published interface:**
```
resolveScope(brand, sourceDocument, scope, anchorPreference?)
  → ScopeResolution { status: covered | partial | unavailable(reason),
                      facts: FactRef[] { factId, effectiveImportance {anchorId, tier, weight},
                                         anchors in scope {anchorId, page number, index node}, links, lineage },
                      coveredParts[], missingParts[] }      (parts are index nodes or page ranges)

sessionBundle(brand, sourceDocument, factIds, constraints)
  → LiveQuestion[] { questionId, version, type, prompt, options, diagram crop URL,
                     modelAnswer, rubric + rubricVersion, factIds, anchorIds, difficulty }
                     (only questions licensed to the brand; server-side only, see below)

lineage(brand, factIds) → mergedInto / splitInto
reportProblem(reporter { brand, accountId, childId }, servedIn: sessionId,
              questionId, version, reason)
```
- **Brand and caller (design review R15):** every call takes the brand from the signed-in session; `reportProblem` is accepted only for a question served to that child. `sessionBundle` stays on the server: the app gets prompt, options and diagram before answering, the verdict, feedback and model answer after, and never the rubric.
- **Never returned:** verbatim text, page images, drafts or review state (AC-C24). **Page numbers and index nodes are returned**, so Prep can point a child to their own textbook pages (Incremental "learn").
- **Caching:** approved versions never change, so items are cached by (ID, version) with no invalidation; scope resolution queries the projection directly (about 180k facts).

### Content: rubric format (catalogue contract, format version 1)
Adopted 2026-11-23. The rubric is part of the content catalogue's published contract; `Marking` in Prep is its only interpreter. **For written types, the evaluator judges each key point and code decides the Verdict.**

```
Rubric (format version 1; versioned with its question)
  questionType
  — mechanical types (marked entirely by code) —
  choice:        correctOptionIds[]
  trueFalse:     correctValue; correction? → keyPoints   (for "true/false with correction")
  blank:         blanks[] { acceptedAnswers[], spelling: exact | tolerant }
  matching:      pairs[]; partialWhen: ≥ n correct pairs
  ordering:      sequence[]; partialWhen: longest run in correct order ≥ n
  — written types (key points judged by the evaluator, Verdict by code) —
  keyPoints[]    { id, statement, weight, required, acceptedPhrasings[], factIds[] }   (factIds ⊆ the question's facts, R23)
  correctWhen:   all required points met AND total weight ≥ correctThreshold
  partialWhen:   total weight ≥ partialThreshold
  misconceptions[] { id, statement }   → any match forces Incorrect
  neverCorrect[]                       answers that must never pass
  tolerance:     spelling slips allowed; key terms must be recognisable (AC-E12)
```

- **Evaluator output** (stored on the response): `{ keyPointId → met | missed | uncertain, misconceptionIds[], confidence, evaluator }`. A required point that is *uncertain* (or low confidence) escalates to the more capable model; past the session cost cap the answer is **Close**.
- **Escalation re-judges only the uncertain points:** the more capable model receives the question, model answer, the child's answer and **only the key points the first model marked uncertain**; the points already judged met or missed are kept. The escalation trigger is **not narrowed** in v1 (any uncertain required point or low confidence), so the grader spike and pilot give a quality baseline first; Peripheral facts escalate like any other.
- **Prompt caching:** every grading request is ordered from most to least shared (fixed grading instructions → question, model answer and rubric → the child's answer), with a cache breakpoint after the fixed instructions, so the shared part is billed at the cache-read rate. The same ordering applies to content pipeline calls.
- **Daily inference limit per child:** written answers sent to a model count against the child's daily limit (see [Usage limits](#usage-limits-generic)); past it, the answer is not sent to a model and the **child's sessions stop for the rest of the day**.
- **Verdict rules in code:** a misconception or a `neverCorrect` match → Incorrect; all required points met and weight ≥ `correctThreshold` → Correct; weight ≥ `partialThreshold` → Partial; otherwise Incorrect. Changing thresholds lets stored responses be re-marked without asking the model again.
- **Partial credit** is expressed by weights, required points and thresholds, not by listing allowed subsets of points.
- **Fill in the blank:** code accepts exact matches and near matches within the spelling tolerance; an answer in the uncertain band between near match and clearly wrong is **Close** (no model call; the fact is asked again later).
- **Mechanical rubrics** are derived by code from the question at generation time; written-type rubrics are generated with the question and reviewed at Gate 2.
- **Worked example:** "Wat is fotosintese?" with K1 *plants make their own food* (2, required), K2 *energy from sunlight* (1), K3 *from water and carbon dioxide* (1); correct at 4, partial at 2. The answer "Plante maak hul eie kos met sonlig" → K1 met, K2 met, K3 missed → weight 3 → **Partial**, with feedback "you forgot water and carbon dioxide".

### Content: review and versioning
Adopted 2026-11-22. One general **Review & Versioning** module (consolidation S10) serves every versioned item: the **fact core**, each **source anchor**, each fact's **link set**, and each **question** (with its model answer and rubric versioned together). A `FactCandidate` is not versioned; it is resolved once.

| State | Values | Kept |
|---|---|---|
| **Version state** (per version) | Draft → In review → Approved, or Rejected; an approved version becomes Superseded when a newer one is approved | Stored, append-only |
| **Item availability** (per item) | Live; **Held** with a reason (≥3 open problem reports; material edit awaiting Gate 2); **Retired** | Holds and retirement stored; whether dependencies are live is **computed** in the catalogue projection |

```
propose(item, content, basedOn: version) → draft version
submit(version)                          → enters the queue its policy chooses
approve(version, reviewer, edits?, editImpact?)
reject(version, reviewer, reason)
hold(item, reason) / release(item, reason) / retire(item, reason)
liveVersion(item)
```

- **Policies per item type** decide review depth, the reviewer role and what approval triggers: **Gate 1** (full) for fact cores and new facts; **light review** for anchors and link sets; **Gate 2** for questions (judgement types fully reviewed; mechanical types in one `ReviewBatch` per generation run and source document, sampled).
- **Reviewer mode per textbook or subject** (a setting): **AI review** (default for year 1, when reviewer capacity is close to zero) or **curator review** (switched on per textbook or subject when capacity exists).
  - **AI review:** an independent AI check (a different prompt and, ideally, a different model from the one that produced the item) reviews **every** item: for fact candidates and anchors it compares them with the page image (verbatim accuracy, importance, links); for questions it checks the question, model answer and rubric against the source facts. **Confident pass → auto-approved and live; doubtful → the curator's queue.** This applies to judgement-type questions too.
  - **Spot checks:** the curator reviews a random sample of auto-approved items at a rate they set; the results give a measured **error rate** per textbook and item kind.
  - **Problem reports** from parents and children are the main safety net; ≥3 open reports still hide a question.
  - **Curator review** keeps the original gates: every fact at Gate 1, sampled batches and full review of judgement types at Gate 2.
- **One draft at a time per item.** A further edit joins the open draft or waits. Approving a draft based on version N when N+1 is live is refused; the editor rebases.
- **Reviewers may approve their own edits** made while reviewing (AC-C10). Edits made outside review (e.g. by a curator) go to a reviewer's queue.
- **Minor / material** applies to fact-core and link-set edits: material (e.g. adding or removing a step in a *part of* group) holds the affected questions until Gate 2; minor keeps them live and queues them for Gate 2.
- **A draft never takes a live version offline;** only a hold or retirement does. Rolling back approves a new version copying an old one.
- **Every transition is logged** (who, when, from, to, reason).
- The module publishes `VersionApproved`, `ItemHeld`, `ItemReleased`, `ItemRetired`; the catalogue projection and its per-version cache update from them.

### Marketing: campaigns, attribution and ad platforms
Added 2026-11-24. Campaign strategy: [../marketing/CAMPAIGN-PLAN.md](../marketing/CAMPAIGN-PLAN.md).

**Internal packages** (one bounded context, one published interface):
| Package | Owns | Notes |
|---|---|---|
| **Campaigns** | `MarketingCampaign` with its phases, budgets, key messages and channels | One campaign per school term; phases follow the term (holiday → warm-up → base → ramp → push, ending at the assessment deadline) |
| **Acquisition** | `Partner`, `LandingLink`, `Touchpoint`; attribution of a sign-up to its touchpoints | A visit's tags and ad click ID are captured first-party at the landing page and stored with the touchpoint; linked to the `BrandMembership` at registration |
| **Ad platforms** | Translators `AdInsightsSource`, `ConversionSink`, `AudienceSink`; mapping table of platform IDs | Only package that knows Meta's terms |
| **Reporting** | Read models: cost per sign-up by campaign, phase, channel and ad; landing-page conversion; checkout drop-off; weekly report | Built from Marketing's own data plus Billing's lifecycle events; partner reports live here too |

**Signals to the ad platform** (user decisions, 2026-11-24):
| Moment | Source | Ad-platform event | Path |
|---|---|---|---|
| Checkout started (redirect to the payment provider) | Billing `CheckoutStarted` | `InitiateCheckout` | **Server** (`ConversionSink`); no browser tag anywhere |
| First successful payment activates the subscription | Billing `SubscriptionStarted` | `Subscribe` (value = fee charged, ZAR) | **Server** (`ConversionSink`) |
| Cancelled | Billing `SubscriptionCancelled` | custom `SubscriptionCancelled` | Server |
| Suspended | Billing `SubscriptionSuspended` | custom `SubscriptionSuspended` | Server |
| Reactivated | Billing `SubscriptionReactivated` | custom `SubscriptionReactivated` (**never** a second `Subscribe`) | Server |
| Audience segments (active / cancelled / suspended) | Marketing, from Account + Billing | Customer-list upload of **every Parent user's email on the account**, hashed (SHA-256, normalised) in the adapter | Server, daily sync; removals on account erasure |

**Rules.**
- **No child data ever leaves the system:** only Parent users' hashed emails (and phone, if held) and the account's ID as `external_id`.
- Events and uploads are sent for **every account**; no consent checkbox and no opt-out (product owner decision 2026-11-24, risk accepted); disclosed in the privacy notice: what is shared (hashed Parent-user emails, subscription events), with whom (Meta) and why (measuring and improving ads). Account erasure removes the account's users from every audience.
- Each delivery uses the source domain event's ID as the ad platform's `event_id`, so retried deliveries are removed by the platform; deliveries go through an outbox like every other cross-context effect.
- The **spend import** is a scheduled batch (daily, the previous 7 days re-imported to absorb late corrections), idempotent by (platform, ad, day).
- **No ad-platform browser tag** (no Meta Pixel) on any page, in line with [TECH-STACK.md](../TECH-STACK.md) "no third-party analytics SDK on any screen" (user decision 2026-11-24). Every ad-platform event is sent from Slaag's server. Matching uses the ad click ID captured first-party on the `Touchpoint` (sent as the platform's click identifier, e.g. `fbc` built from `fbclid`), the Parent user's hashed email, the account ID as `external_id`, and the request's IP address and user agent recorded with the event. Landing-page views are measured from touchpoints, not sent to the ad platform.

### Paths that must not race (serialized writes)
Every rule is enforced **explicitly**, by a conditional update, a uniqueness rule or a per-aggregate version check. None relies on the store's default isolation level.

| # | Invariant | Race | Enforcement |
|---|---|---|---|
| 1 | ≤ 3 Child members per account | Two concurrent "add child" requests each see 2 | Writes to the `Account` aggregate are serialized |
| 2 | Link code single use | Two devices redeem at once | Conditional update unused → used |
| 3 | One User per verified email | Concurrent sign-ups with different methods | Uniqueness on normalised email |
| 4 | Each payment fact applied once; no backward moves | Repeated or out-of-order notifications | Fact ID recorded in the same transaction as the state change; writes to each `BillingAccount` and each `Subscription` serialized; facts older than the last one applied for the same mandate and cycle ignored; reconciled daily against the provider-reported status |
| 5 | One overdue + one suspension notice per failure episode | Retried notification sends a second email | Notice intent (`BillingNoticeDue`) recorded in the same transaction as the standing change (outbox), with the episode on the `BillingAccount`; one `noticeId` per episode and kind, unique in Notifications; never repeated automatically when the outcome is unknown. An administrator may knowingly send it again (NOTIFICATIONS-CONTEXT.md N25) |
| 6 | Offer sign-up cap | Last places taken twice | Conditional increment on the offer |
| 7 | Offer discount once per account, brand and product | Concurrent checkouts | Uniqueness on (account, brand, product) |
| 8 | One suggested next session; parent's strategy choice wins | Parent and child edit at once | Version check on `Assessment` |
| 9 | Missed vs Started | Child starts while the missed-session job runs | Conditional Scheduled → Missed only if not started |
| 10 | Each answer counted once in mastery | Background answer sync retries | Client-generated response ID; response and mastery update in one transaction |
| 11 | LLM cost cap per session | Two borderline answers at once | Conditional increment on the session's spend |
| 12 | Credits once per activity | Redelivered event | Triggering event ID is the ledger entry key |
| 13 | A revoked device can't obtain a new access token | A refresh races the revocation | Refresh is a conditional check against the `LinkedDevice` record (only non-revoked devices get a token). Requests themselves are verified from the 30-minute access token alone, with no store lookup, so a revoked device keeps working for **at most 30 minutes**. Starting a **prep session** also checks the device is still linked (one lookup per session), so a revoked device can't start a new one (2026-12-19) |
| 14 | Suspension blocks children immediately | Stale copy of Access | Access read from Billing's published query (`getSubscriptionAccess(account, brand, product)`) at request time; never copied; decided by the subscription's status alone |
| 15 | A usage limit is never exceeded; the breach is flagged and alerted once per window | Concurrent answers from several devices of one child | Conditional increment on the (subject, limit, window) counter; the first increment that would pass the limit sets the flag and writes `UsageLimitReached` to the outbox in the same transaction |
| 16 | `SubscriptionStarted` once per subscription; reactivation never counts as a sign-up | First payment notification redelivered, or a reactivation payment | Flag "has started" on the `Subscription` set in the same transaction as the event in the outbox; the subscription is never replaced, so later activations publish `SubscriptionReactivated` |
| 17 | Each lifecycle event sent to the ad platform once | Outbox redelivery | Delivery keyed by the source event ID; the same ID sent as the platform's `event_id` |
| 18 | At most one live payment mandate per billing account | Parent completes two checkouts in two tabs | Starting a checkout supersedes any pending mandate; a second activation is applied, then ended at the provider and refunded, and staff are flagged |
| 19 | One open draft per fact core, anchor or question | Two curators start editing the same item | Partial uniqueness on (item, status = draft) (Content design review R17) |
| 20 | A fact candidate is resolved once (Gate 1) | Two curators accept, merge or reject the same candidate | Conditional update pending → resolved |
| 21 | One current version of each printed page | Two uploads of the same page both become current | Uniqueness on (edition, printed page, spread side) where current (with `ClaimPage`, R8) |
| 22 | Replaced questions are retired once the replacement set is decided (R7) | An approval and a rejection finish at once; each sees the other still pending | Each terminal decision locks the generation run's row before checking the replacement set |
| 23 | Hold at open reports from 3 different accounts | A third report races a review resolution or a retirement | Report, review resolution and retirement lock the question's row; uniqueness on (question version, account) for open reports; client report ID makes retries no-ops |

### Consistency between contexts
- Domain events use a **transactional outbox**: an event is saved in the same transaction as its state change and delivered **at least once** through the work queue. **Every handler is idempotent**, keyed by event ID. Delay is seconds, inside the 5-minute alert limits (AC-O1, O4).
- **Amount changes at the payment provider** (standard fee changes, AC-A39; offer reversion, AC-A33, after launch; a second product, D9) are one multi-step process with confirmation: schedule → for a standard fee change, wait for proof that the parent's email went out at least 30 days before (otherwise postpone, BILLING-CONTEXT.md B15) → request the change at the provider within the lead time before the billing date → wait for the provider to confirm → flag staff if unconfirmed the day before the billing date.
- **Standing → subscriptions:** a payment fact changes the `BillingAccount` in one transaction; each subscription follows (Suspended, reactivated) through an internal event in its own transaction, seconds later.

### Derived data (rebuildable from the system of record)
| Read model | Sync | Staleness |
|---|---|---|
| Parent dashboard, session log | Computed on read from Prep's published queries | None |
| Readiness % | Maintained by Prep in the same transaction as mastery | None |
| Content coverage | Computed on read inside Content | None |
| Weekly digest | Scheduled batch, Sunday evening | Weekly |
| Partner reports, marketing reports (cost per sign-up, conversion, checkout drop-off) | Scheduled batch, daily, after the ad-spend import (Marketing › Reporting) | ≤ 24 h |
| Audience segments uploaded to the ad platform | Scheduled batch, daily; removals within 24 h | ≤ 24 h |
| Per-child tuning | Batch after each Result is recorded | Per assessment |

### Hot keys
None expected at year-1 scale; the session-due burst spreads across children. The hot read path (catalogue bundles) is cached by version (Phase 3).

## Module Design (Deep Modules)
Phase 5 review of the Phase 1–4 module set (2026-11-16). All consolidations were adopted before any code was written, so they are part of the design, not debt.

### Published interfaces per context
Each context exposes one small published interface that hides a lot behind it; ports exist only for outside services and storage.

| Context | Published interface (in short) | Hides |
|---|---|---|
| Prep | add/change assessment, switch strategy, start/finish session, submit answer, record result, dashboard queries | Planning, strategies, importance, mastery, marking, LLM grading, cost cap |
| Content | `ContentCatalogue` (see [Content: the live catalogue](#content-the-live-catalogue)): resolve scope (facts with in-scope anchors and `effectiveImportance`), session bundle (questions anchored in the child's source document), fact lineage, report a problem; back office: upload, review, re-anchor, generate, publish | AI pipeline, versioning, review gates, page reading, reconciliation, image storage |
| Billing | `getSubscriptionAccess(account, brand, product)`, `billingOverview(account, brand)`; checkout per product (optionally with an offer), resume, reactivate, cancel, start card update; handle payment notification; back office: refunds, fee schedule, flags, offers; publishes lifecycle events and `BillingNoticeDue` | Billing accounts, payment mandates, payment standing, the lifecycle state machine, provider quirks, pro-rata, discounts, amount changes, reconciliation |
| Marketing | record touchpoint, attribute sign-up, campaign/partner/landing-link management (back office), reporting queries; handlers for Billing and Account events; scheduled spend import and audience sync | Ad-platform APIs and terms, hashing, delivery retries, attribution rules |
| Identity & Access | sign-in flows, issue/redeem link code, refresh device access token, revoke device, authenticate request | Provider sign-in, credentials, token issuing and verification, rate limits |
| Account | register, add member (Parent or Child), enrol subject, set consent, directory queries | Consent, memberships, roles, schools |
| Notifications | Event handlers only: other contexts publish events and never call it (NOTIFICATIONS-CONTEXT.md N2). Publishes one event, `FeeChangeNoticeOutcome`, for Billing (N24). For the apps: mutes, push registrations, delivery history | Channels, devices, templates, digest |
| Rewards | event handlers, set goal, balance/goal queries | Credit table, levels, streaks |
| Platform Config | resolve brand, resolve language, `Messages.render(messageKey, params, {brand, language})` | Brand records, fallback rules, message catalogues |
| Usage Limits *(generic module, any context)* | `consume(subject, limitKey, amount) → Allowed \| LimitReached{firstBreach}`, `status(subject)`, staff: `clearFlag`, `setOverride` | Limit definitions, counters per window, flags, `UsageLimitReached` event |

### Consolidations
| # | Smell avoided | Where | Design |
|---|---|---|---|
| S1 | Planning split into steps by time, as thin classes sharing the same knowledge | Prep | One deep **`PrepPlan`**: `plan(assessment, mastery, today) → decision {strategy, portion, nextSession, messageKeys}`; strategies are plug-ins inside it (AC-E20); runway never leaves it |
| S2 | Grading knowledge leaking through the rubric format between Content and Prep | Content ↔ Prep | One **`Marking`** module in Prep: `mark(liveQuestion, answer, sessionBudget) → Verdict` for all question types (mechanical types by code; written types from key-point judgements, Verdict by the rubric's rules in code); the rubric format is defined once, versioned, in the content catalogue's published contract |
| S3 | Importance semantics duplicated across runway, selection, spacing, last-minute exclusion, readiness, weak keywords | Prep (+ catalogue contract) | Choosing which anchor's importance applies is **`effectiveImportance`**, defined once in the catalogue contract and used by both Content (generation defaults) and Prep. One **`Importance`** policy in Prep turns the effective tier + weight into priority, spacing and readiness weight; Content only assigns tiers and weights per anchor |
| S4 | Fact-link semantics re-implemented in several places | Prep | Hidden inside one **`Mastery`** module (`record`, `estimate`, `readiness`); Content only stores typed links |
| S5 | One port per need between contexts → thin pass-throughs | All contexts | **One published interface per context** (table above); `LearnerTuning` internal to Prep |
| S6 | Brand/language lookup and fallback repeated in every channel | All channels | One **`Messages`** module (Platform Config) used by every presenter and template |
| S7 | Alert routing spread across producers | Notifications | One **alert catalogue**; the event-to-alert mapping lives only in Notifications |
| S8 | Provider statuses interpreted in both the webhook translator and the aggregates | Billing | The translator and the **collection check** emit only **provider-neutral facts** (`MandateActivated`, `PaymentSucceeded`, `PaymentFailed`, `MandatePaused`, `MandateEndedByPaymentProvider`, `MandateEndConfirmed`, `AmountConfirmed`); every lifecycle decision lives only in `BillingAccount` and `Subscription` |
| S9 | "May this request proceed?" spanning three contexts, checked differently per endpoint | Edge | One **request-context resolver**: brand, language, actor and access worked out once per request, before any use case |
| S10 | Draft → review → approve → publish → hide built separately for each content item type | Content | One general **`Review & Versioning`** module for any content item; Gate 1 and Gate 2 are policies on it |
| S11 | Scheduled jobs holding domain rules | Several | Jobs are **thin triggers** calling use cases; rules stay in aggregates |
| S12 | Settings scattered | Prep | One **`PrepSettings`** with decided defaults; per-child tuning overrides |

**Deliberately not merged:** Marking stays out of Content; Rewards and Notifications stay out of Prep (separate knowledge, separate reasons to change).

### Usage limits (generic)
Adopted 2026-11-23. A **generic module** any context uses to put a ceiling on how much one subject (a child, a parent, a device, a family) may consume in a time window, to protect against a compromised device or account and runaway cost. Limits are **settings with decided defaults**, not code.

```
UsageLimits.consume(subject, limitKey, amount = 1) → Allowed | LimitReached { firstBreach }
UsageLimits.status(subject) → [{ limitKey, used, limit, window, flagged }]
UsageLimits.clearFlag(subject, limitKey)              staff only
UsageLimits.setOverride(subject, limitKey, limit)     staff only, with a reason
```

- **Limit definition** (setting): `limitKey`, subject type, window (calendar day in the platform time zone, Africa/Johannesburg, or a fixed length such as 15 minutes), default limit, action on breach, optional **block period** after a breach (the subject stays at its limit until it ends, even into the next window), and whether a breach **alerts staff** (default yes).
- **Subject types:** child, parent, device, family, and for unauthenticated attempts an **IP address** (stored only as a keyed hash) or an app or browser **installation ID**.
- **Counter** per (subject, limit key, window), incremented with a conditional update (no-race invariant 15); counters for past windows are kept for reporting, then aged out.
- **On the first breach in a window:** the subject is **flagged** and `UsageLimitReached { subjectType, subjectId, limitKey, window, used, limit }` is published through the outbox. **Notifications** sends a **system administrator** alert (a staff recipient, email); the flag is shown on the subject's record in the back office and the per-device support timeline, whichever device was used. Further breaches in the same window are counted but not alerted again.
- **Callers decide what "not allowed" means** for their own work: the limit module never blocks requests itself.
- **First limit:** `child.writtenAnswerInference.daily`, subject = **child** (not device, so it covers every device and the parent's app), default **300 written answers per day**. Prep's `Marking` calls `consume` before sending a written answer to a model (one count per answer, escalation included). Past the limit, **Prep stops the child's sessions for the rest of the day:** the answer that would pass the limit is not sent to a model, the current session ends with its progress saved, and no session can start until the next window; the child sees a neutral "done for today" message (a message key, no hard-coded text). The flag is **visible to staff only**. Staff clearing the flag or raising the limit lets sessions start again the same day; otherwise the counter resets with the next window. A suggested session that can't start because of the limit is **Missed as normal** (the parent gets the usual missed-session alert); accepted as an edge case.
- **Second limit:** `linkCode.failedRedemption` (Identity & Access, [IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I14), subjects **IP address** and **installation ID**, **10 failed link-code attempts per 15 minutes**, then blocked for **1 hour**; no staff alert or flag. Identity checks `status` before a redemption and calls `consume` after a failed one.
- **Future limits** (e.g. sessions started per day) are new definitions on the same module, with no new mechanism. Parent sign-in attempts stay with the sign-in provider's own limiter.

## Design Conventions
Adopted 2026-11-16 (Phase 5); apply in every code review.

- [ ] **Domain names only.** Name modules, types, methods and events after [glossary](#domain-glossary-ubiquitous-language) concepts. Never `Manager`, `Helper`, `Util`, `Processor`. A name that resists is a design signal: raise it, don't work around it.
- [ ] **Behaviour lives in aggregates;** use cases only coordinate (load, call, save, publish). No business rule in inbound adapters, presenters, handlers or jobs.
- [ ] **One module per piece of knowledge.** If a change forces edits in two modules in lockstep, merge them or extract the shared knowledge.
- [ ] **Interface comments first.** Before implementing a module or published interface, write what it promises (inputs, outputs, invariants, failure behaviour), not how it works.
- [ ] **Settings have decided defaults in one place** (e.g. `PrepSettings`); no new configuration parameter without a default and a reason.
- [ ] **Jobs and event handlers are thin triggers** that call a use case, and are idempotent (see [Data & Consistency Decisions](#data--consistency-decisions)).
- [ ] **Code in English, using the glossary's code names;** user-facing text only through `Messages`.
- [ ] **Inbound and outbound adapters.** Everything that calls into a context goes through an **inbound adapter**: our own web app, Android app and back office included, since "external" means outside the core, not a third party. Everything a use case calls out to goes through a port implemented by an **outbound adapter**. Inbound adapters do one translation step only: validate input, resolve the request context, call one use case (or one query service), and present the result. No controller → handler → use-case stacks; in TanStack Start the server function *is* the inbound adapter. Calls between contexts in the same process go straight to the other context's published interface, with no serialisation. Commands go through use cases; screens that only read may call a query service over a read model directly. Don't name anything "delivery" or "mediator".
- [ ] **Every outside service sits behind an interface we own** (table below). Provider IDs, prompts and payload formats live only in the adapter; the domain never stores a provider's own identifiers. Forking-road test: any provider can be swapped within a week.
- [ ] **One source per contract:** the mobile API contract, domain event schemas, the rubric format and settings are each defined once; server and Android types are generated from that one source.
- [ ] **Design by contract:** aggregates assert their invariants and fail immediately and loudly; every request is validated against its contract at the edge.
- [ ] **Orthogonality check in review:** ask "if this requirement changed dramatically, how many modules would change?"; the expected answers are in the change-impact table below.

### Owned interfaces for outside services
| Port | Context | Build order |
|---|---|---|
| `AnswerEvaluator` (LLM step of `Marking`) | Prep | 1 (riskiest; used by the grader spike) |
| `ContentAI` (reading, extraction, generation) | Content | 1 |
| `PaymentGateway` + provider-event translator | Billing | 1 |
| `PushSender`, `EmailSender` | Notifications | 2 (tracer bullet) |
| `Clock`, `EventPublisher` (outbox), `FeatureFlags` | All | 2 (tracer bullet) |
| `IdentityProvider` (social sign-in) | Identity & Access | 2 |
| `MediaStore` | Content | 3 |
| `ConversionSink`, `AudienceSink` (ad platform, outbound) | Marketing | 2 (needed before the first campaign) |
| `AdInsightsSource` (ad platform, inbound) | Marketing | 3 (repo script bridges until built) |
| `SourceRepository` (source PDFs by Drive file ID; Drive is their store) | Content | 2 |

### Change impact (orthogonality)
| Change | Modules touched | Guard |
|---|---|---|
| New brand | Configuration only (+ per-brand app build) | Static check: no hard-coded brand (AC-B1) |
| New language | Message catalogues + content set | Static check: no hard-coded text (AC-X1) |
| New prep strategy | `PrepPlan` plug-in only | Strategy contract test |
| New alert type | Notifications mapping + message keys | — |
| Swap a provider | One adapter | Adapter contract tests |
| Rubric format change | Catalogue contract version + `Marking` | Rubric version contract tests |
| **New question type** | Content generation + `Marking` + client rendering (3 places; inherent to the problem) | Question type defined once in the catalogue contract; clients render from it |
| Mobile API change | Mobile-API inbound adapter; versions N and N-1 supported | Mobile API contract tests (N, N-1) |
| New ad platform (e.g. Google Ads) | Marketing › Ad platforms adapters only | Ad-platform contract tests |
| New member role (e.g. Teacher) | Account (role + invariants) + authorisation at the edge | Role contract tests |

## v1 Scope & Staging
Signed off 2026-11-16 (Phase 8). The time is fixed (pilot January 2027, launch February 2027; the pilot is **early access**, public and paid, since 2026-12-10, see PRD AC-L1–L1c); scope was cut to fit, never the expensive-to-reverse decisions.

**Never cut (expensive to reverse; all in v1):** brand and language resolved at the edge, with no hard-coded text or brand; one parent identity across brands with per-brand memberships; stable fact and anchor IDs, fact lineage with mastery carry-over, immutable content versions, responses recording question and rubric versions; outbox, idempotency and the 18 no-race invariants; Access plus the four subscription lifecycle facts as Billing's only published language; device linking; POPIA consent, the privacy-notice line on ad-platform sharing, and self-service account deletion; outcomes (Results, strategy history) recorded from day 1; touchpoints and lifecycle events recorded from the first campaign.

| Stage | In scope |
|---|---|
| **Before the first marketing campaign (target 5 January 2027, moves with product readiness)** | Marketing minimum: `Touchpoint` capture on landing pages and at registration; `SubscriptionStarted` / `Cancelled` / `Suspended` / `Reactivated` published by Billing and delivered as ad-platform events through `ConversionSink`; `CheckoutStarted` published by Billing and sent as `InitiateCheckout` from the server; daily audience sync of Parent users' hashed emails through `AudienceSink`; privacy-notice line on ad-platform sharing. The weekly spend import runs as a repo script until `AdInsightsSource` is built |
| **Pilot = early access (January 2027)** | Parent sign-in and identity linking; accounts, members and roles, learner profiles, schools, subjects; device linking. **Full billing lifecycle** (pilot is paid): checkout, webhooks, Overdue → Suspended → reactivation, cancellation and resuming, card update, collection checks after each billing date, cooling-off refunds recorded by staff; built on the billing account / subscription-per-product / charge-line model with one product (Prep). The amount-change process lands with the first fee change or D8, whichever comes first. **Content pipeline** for the **most-used textbook per subject per grade, Term 1**, including the **AI index-tree proposal** from the table-of-contents photo and **meaning-based duplicate detection** for "generate more questions"; simple back-office tools (one-by-one importance edits, coverage as a table of counts). **Prep:** all three strategies (Incremental, Standard, Last-minute), every technique, a **simple mastery rule** behind `Mastery`, the two-step grader. Per-event alerts, missed-session detection, parent dashboard. **Full gamification** (credits, celebration, streaks, levels, badges, cosmetics, parent reward goals). Brand and language seams |
| **Launch (February 2027)** | The other launch textbooks (Term 1). **Landing links and codes** (Marketing): managed `LandingLink`s with tagged URLs, codes and QR codes, recorded as touchpoints and attributed to sign-ups (tagged URLs alone already work from the first campaign). **Weekly digest**. *Partners, offers, discounts, membership numbers, fee reversion and partner reporting moved after launch (D8, 2026-11-24).* |
| **After launch** | The Debt Ledger below (D1–D7), each with its revisit trigger |

**No circuit breaker:** if pilot readiness is at risk, nothing moves from pilot to launch; the pilot date moves instead (user decision, 2026-11-16).

**Schedule risks:** the paid billing lifecycle (riskiest integration on the pilot's critical path; payment-sandbox contract tests and Safety Net Map #4 must be green before the pilot), Incremental, full gamification, the AI index-tree proposal and meaning-based duplicate detection all land in the ~7 weeks before the pilot.

## Debt Budget & Broken-Windows Policy
Adopted 2026-11-16 (Phase 7).

- [ ] **Broken windows:** fix in the same change, or **board up**: a tracked ticket **plus** a [Debt Ledger](#debt-ledger) row with owner and revisit trigger. No untracked TODOs; review rejects new debt without a ticket. (Owner: team, P1)
- [ ] **Debt budget:** **10% of each iteration** for design improvement and debt until the February 2027 launch, then **20%**. (Owner: team, P1)
- [ ] **Review question on every change:** "does this make the system simpler?", alongside "does it work?". (Owner: team, P1)

## Debt Ledger
Deliberately deferred work (Phase 8, 2026-11-16). Each keeps its seam from day 1, so adding it later is additive. Boarded-up broken windows are added here too (see policy above).

| # | Deferred | Seam kept from day 1 | Revisit trigger | Owner | Priority |
|---|---|---|---|---|---|
| D1 | Per-child tuning of strategy cut-offs and portion sizes (AC-E20, E24) | Results and strategy history recorded; defaults in `PrepSettings` | ≥ 3 Results for ~30% of active children | Team | P2 |
| D2 | Statistical knowledge-tracing model | `Mastery` interface; simple, explainable rule behind it | Pilot data shows the rule's readiness disagrees with test Results | Team | P2 |
| D3 | "Label the diagram" question type (AC-C9, C13) | Diagram facts extracted and reviewed; question type defined once in the catalogue contract | Core question types stable in production and grader agreement ≥ 90% | Team | P3 |
| D4 | Automated 12-month retention deletion with 30-day warning (AC-A16) | Suspension and cancellation dates recorded; self-service deletion (AC-A17) live | December 2027 (2 months before the earliest possible warning) | Team | P1 when triggered |
| D5 | Test second-brand rehearsal (AC-B8) | Brand resolved at the edge from a config record; static check against hard-coded brand | Decision to start brand #2 | User | P2 |
| D6 | Bulk importance edit per index node (AC-C28 bulk) | Tier and weight editable per fact, versioned | Curators spend > 2 h/week on one-by-one edits | Team | P3 |
| D7 | Full content coverage dashboard (AC-C6) | Table of counts per textbook | Curator or staff request after launch | Team | P3 |
| D8 | Partners and offers: `Partner`, `Offer`, discounts at checkout, membership numbers, **automatic fee reversion** (AC-A33), partner reporting (AC-A35) | `Offer` and `Partner` aggregates designed; `LandingLink` can refer to an Offer by ID; `SubscriptionStarted` carries an optional offer ID; subscription fee history append-only | First partner agreement signed, or a decision to run an offer | User | P2 |
| D9 | **Second products and consolidated charges:** selling another product to an account, once-off pro-rata charge on the live mandate, multi-line charges, recurring amount as the sum of subscriptions | `Product`, `Subscription` per product, `BillingAccount` with one mandate, `Charge` with lines, `getSubscriptionAccess(…, product)`, lifecycle events carry the product; one amount-change process | Decision to sell a second product | User | P2 |
| D10 | **Series-specific ingestion prompts:** textbook series lay pages out differently (e.g. keywords in a margin box in one series, highlighted in the body or listed at the start of a unit in another), so extraction, importance-signal and AI-review prompts may need a variant (layout profile) per series | Prompts are versioned files behind the `ContentAI` port; every AI output records model and prompt version; `Series` is an entity every textbook belongs to; production signals (spot-check error rate, curator edits) can be split by series | Spot checks or curator edits show extraction metrics (e.g. keyword recall, importance-tier accuracy) differ materially between series once several series are ingested | Team | P2 |
| D11 | **Two-step verification for staff sign-in** (IDENTITY-CONTEXT.md I13) | Staff sign-in runs on the sign-in provider, which offers an authenticator-app second step; staff permissions are separate from sign-in methods | Before staff outside the founding team get back-office access, or any staff account compromise | User | P1 when triggered |

## Decision Log
| Date | Decision | Why | Alternatives rejected |
|---|---|---|---|
| 2026-11-16 | **Modular monolith:** one deployable codebase and one system of record, with strict module boundaries; background work may run as a separate process from the same codebase | One small team; no proven context seams yet; keeps refactoring across modules cheap | Separate services (e.g. Content and Prep Engine deployed alone): operational load for one team, and a distributed monolith if seams are wrong |
| 2026-11-16 | **Dependency Rule enforced through ports owned by use cases;** full boundaries at inbound adapters, data store, payment provider, AI content provider and LLM grader; partial at notifications, identity, object storage and clock; collapsed for plain reference data | Full boundaries go where change or vendor risk is likely; the rest avoids ceremony | Collapse the data-store boundary (core not testable without the store); full boundaries everywhere (ceremony with no protection) |
| 2026-11-16 | **Brand and language resolved at the edge;** the core handles IDs and message keys only | Multi-brand and multi-language from day 1 without code changes (PRD AC-B1, X1) | Brand/language checks inside use cases (leaks "Slaag" and language assumptions inward) |
| 2026-11-16 | **Modules interact only through published use cases and domain events** | Keeps future service seams open; prevents a shared-data monolith | Shared access to tables across modules |
| 2026-11-16 | **Eight bounded contexts:** Prep, Content, Family, Billing & Campaigns, Identity & Access, Rewards, Notifications, Platform Config. *Revised 2026-11-24: nine contexts; Family → Account, Billing & Campaigns → Billing, new Marketing (see below).* | Each has its own language and changes for its own reasons | One unified model (contradictory "Child", "Subscription", "Fact") |
| 2026-11-16 | **Planner and Prep Engine merged into one Prep context** | They share Assessment, Session, Mastery, Strategy and Portion with one meaning; splitting forces a shared kernel | Two contexts with a shared Assessment/Mastery model |
| 2026-11-16 | **Content is one context exposing a published content catalogue** of approved live versions | Prep must never see drafts or pages; one context keeps versioning and publishing together | Separate Authoring and Catalogue contexts (more moving parts for one team) |
| 2026-11-16 | **Core domain = Prep + Content's fact model** (importance, links, model answers, rubrics); ingestion/review workflow, Family, Billing, Rewards, Platform Config are supporting; sign-in, payment processing, email/push, AI providers are generic | The engine is only as good as the facts it drills | Prep alone as core (under-invests in fact quality) |
| 2026-11-16 | **Billing publishes only Access;** subscription states and provider terms stay inside Billing behind a translation layer. *Revised 2026-11-24: Billing also publishes four lifecycle facts (see below); the state machine and provider terms still stay inside.* | Keeps provider quirks (failed-attempt webhooks, paused status) out of every other context | Other contexts reading subscription status |
| 2026-11-16 | **Terms fixed:** Verdict (answer outcome), Result (post-test rating + score), Grade (school grade only), Access, Session (prep only), Scope vs fact set, Mastery vs Readiness | Removes the PRD's double meanings of "grade", "mark", "subscription", "session" | Keep PRD wording as is |
| 2026-11-16 | **AssessmentMastery is its own aggregate,** separate from Assessment | Written on every answer; keeps Assessment small and avoids write contention | Mastery inside Assessment |
| 2026-11-16 | **Scale up one system of record vertically; no replicas, shards or regions in year 1** | Estimates show < ~100 GB/year and at most a few hundred writes/s at 10,000 families | Read replicas or sharding up front (operational cost with no load to justify it) |
| 2026-11-16 | **Adopt now: async work queue** for push/email fan-out, the AI content pipeline and scheduled jobs (missed-session check, daily runway recalculation, weekly digest, retention/erasure, fee reversion) | Absorbs the session-due burst and keeps slow or bulk work out of user requests | Doing fan-out and jobs inside requests |
| 2026-11-16 | **Adopt now: prefetch each session's question bundle; send answers in the background** | Absorbs the long round trip from users to the server and the session-due burst | Fetch one question at a time |
| 2026-11-16 | **Adopt now: cache published content by version** (inside the app) **and an edge cache** for static files, page images and diagram crops | Published versions never change, so cache invalidation is trivial; images dominate egress | Shared cache cluster (deferred) |
| 2026-11-16 | **Borderline answers are graded synchronously; the child waits for the Verdict.** The LLM call has a strict timeout and a cap on concurrent calls; on timeout, cap or cost cap the Verdict is **Close** (AC-E11–E12) | Simplest experience for the child; ~25 calls in flight at peak is manageable | Model answer first, Verdict delivered later through the queue |
| 2026-11-16 | **Targets: 99.5% availability, RPO 15 min, RTO 4 h;** single primary with continuous backups | Fits one small team; at most 15 minutes of a child's progress can be lost | 99.9% with a standby and automatic failover (more to run); 99% with nightly backups (a lost day before an exam hurts trust) |
| 2026-11-16 | **Deferred, with triggers:** vertical upsize when the store's CPU stays above 60% or writes exceed 1,000/s; read replica when reporting queries slow the answer path; shared cache when there is more than one app instance *and* catalogue reads are hot; sharding above ~1 TB or beyond one server's writes; multi-region above a contracted 99.9%; services when a context's load or release pace clearly diverges | Each move waits for the number that justifies it | Building for 100k families at launch |
| 2026-11-16 | **One system of record, partitioned logically by context;** no cross-context writes or write-path joins | One team, one backup/restore; seams kept clean for a later split | Separate stores per context (multi-step processes across contexts; more backups) |
| 2026-11-16 | **Assessment fact sets are re-resolved live** from the published catalogue at each session plan; mastery keyed by stable fact ID | Content corrections and importance changes reach children from the next session (AC-C28, P12) | Fixed snapshot at creation (ignores corrections) |
| 2026-11-16 | **Responses record the exact question and rubric version** | Traceability and grader validation survive content changes | Reference the question only |
| 2026-11-16 | **14 invariants enforced explicitly** (15 since 2026-11-23: usage limits) (conditional updates, uniqueness, per-aggregate version checks), never by default isolation | Write skew passes single-user tests and fails under load | Rely on the store's default isolation |
| 2026-11-16 | **Transactional outbox + at-least-once delivery + idempotent handlers** for all cross-context events and outbound emails | No lost or doubled alerts, credits or billing emails | Publish after commit (events lost on crash); distributed transactions |
| 2026-11-16 | **Derived views computed on read or by scheduled batch;** readiness % maintained with mastery | Enough at this scale; nothing extra to keep in sync | Event-driven projections for every view |
| 2026-11-16 | **Access and device revocation read live** from the system of record on every request. *Device-revocation part superseded 2026-11-16 by the 30-minute access-token decision below; Access is still read live.* | Suspension and revocation must apply on the next request (AC-A12, A15) | Cached copies in other contexts |
| 2026-11-16 | **Linked devices use 30-minute access tokens,** verified without a store lookup and refreshed with the long-lived device credential *(the credential became a device key pair on 2026-12-17)*; revocation blocks the next refresh, so **a revoked device stops working within 30 minutes** | Checking the device record on every request costs too much load on the system of record (user decision) | Immediate revocation by checking the device on every request |
| 2026-11-16 | **Deep modules over pipelines** (Phase 5): `PrepPlan`, `Importance`, `Mastery`, `Marking`, `PrepSettings` in Prep; one general `Review & Versioning` in Content; one `notify()`; one `Messages.render()`; one request-context resolver at the edge; one published interface per context. Details: [Module Design](#module-design-deep-modules) | Each piece of knowledge in one module; small interfaces hiding a lot | Per-step policy classes and one port per need (classitis, information leakage) |
| 2026-11-16 | **The rubric format is part of the content catalogue's published contract,** defined once and versioned; `Marking` is its only interpreter | Stops grading knowledge leaking between Content and Prep | Each side keeps its own view of the rubric |
| 2026-11-16 | **Every outside service has a timeout, circuit breaker, separate capacity and fallback** (Phase 6); see [RELIABILITY.md](RELIABILITY.md) | A slow dependency must never freeze learner traffic | Defaults with no timeouts; shared pools |
| 2026-11-16 | **LLM grader: 4 s total budget, ≤30 concurrent calls, no retry; fallback Verdict Close.** Close is **neutral for mastery** and the fact is re-asked later | The child is never blocked or penalised by a provider problem | Partial credit for Close (overstates mastery) |
| 2026-11-16 | **Feature flags per brand and family cohort, with kill switches** (LLM grading, each strategy, campaigns, each language); rollback within 10 min; expand-contract migrations | Release separately from deploy; switch off a misbehaving part without deploying | Deploy straight to everyone, rollback only |
| 2026-11-16 | **Before the pilot: load test at 3× burst, 24 h soak, one GameDay** (non-production); no production chaos testing in year 1 | Failure handling proven before real families depend on it | Load test only |
| 2026-11-16 | **Tracer bullet: "child on a linked device adds a test → one suggested session → parent alerted"** as production code and the first CI gate (Phase 7); see [TESTING.md](TESTING.md) | Passes through every ring, both channels, the outbox, queue and Notifications | "Answer one question" first (skips the event path) |
| 2026-11-16 | **Throwaway grader spike (3–5 days) before building `Marking`;** the teacher-marked evaluation set is kept as the grader's regression test | Afrikaans grading accuracy (AC-E9) is the riskiest unknown; find out before the pilot | Measure agreement only in the pilot |
| 2026-11-16 | **Owned interface for every outside service; one source per contract; contract tests shared by fakes and real adapters** | Any provider swappable within a week; fakes cannot drift | Calling provider SDKs from use cases |
| 2026-11-16 | **Debt budget 10% until launch, then 20%; broken windows fixed or boarded up with a ticket + Debt Ledger row** | Pre-launch crunch without letting entropy start | Fixed 15% or 20% throughout |
| 2026-11-16 | **v1 staged as pilot (Jan 2027) / launch (Feb 2027) / after launch** (Phase 8); see [v1 Scope & Staging](#v1-scope--staging) | Fixed time, flexible scope; no expensive-to-reverse decision cut | Everything at once; open-ended scope |
| 2026-11-16 | **Pilot is paid;** the full billing lifecycle is on the pilot's critical path | User decision; settles the PRD's open "pilot pricing" assumption | Free pilot with billing by launch |
| 2026-11-16 | **In the pilot by user choice:** all three strategies, full gamification, AI index-tree proposal, meaning-based duplicate detection; **by launch:** fee reversion, full partner reporting, campaigns, weekly digest. *Revised 2026-11-24: partner and offer features moved after launch (D8).* | User decisions | Deferring these to launch or after launch |
| 2026-11-16 | **Not built for v1 (deferred with triggers):** per-child tuning, statistical knowledge tracing, "label the diagram" questions, retention deletion job, second-brand rehearsal, bulk importance edit, full coverage dashboard; see [Debt Ledger](#debt-ledger) | No data, no users or no deadline needs them before launch; each keeps its seam | Building them before the pilot |
| 2026-11-16 | **Mastery starts as a simple, explainable rule** behind the `Mastery` interface | Nothing to fit a statistical model to before the pilot; the interface doesn't change when it is swapped | Statistical knowledge tracing before the pilot |
| 2026-11-16 | **No circuit breaker:** if pilot readiness is at risk, the pilot date moves rather than scope | User decision | Pre-agreed order of cuts from pilot to launch |
| 2026-11-22 | **Facts have one or more source anchors;** a source is a source document with its metadata, page version, section and region; each anchor holds its own verbatim text and its own importance; the fact holds one canonical statement. See [Content: facts, anchors and lineage](#content-facts-anchors-and-lineage) | Fact IDs (and mastery) survive re-photographed pages and additional sources; importance can differ by source and be chosen at consumption | Facts owned by one page (re-upload resets mastery); importance per fact (loses source-specific signals) |
| 2026-11-22 | **Re-anchoring keeps fact and anchor IDs and gets a lightweight review;** a changed canonical statement still gets full Gate 1 | Teacher time goes to real changes | Full Gate 1 for every fact on a replaced page |
| 2026-11-22 | **Merge and split create new fact IDs, record lineage and carry mastery over:** split children inherit, a merge takes the lower estimate; a merged fact keeps all anchors of the facts it replaces | Mastery continuity is crucial (user decision); the lower estimate never overstates readiness | Starting fresh (replaces the 2026-11-16 rule); keeping one old ID on merge |
| 2026-11-22 | **`effectiveImportance` is defined in the catalogue contract:** strongest anchor in scope, or strongest anchor of a preferred type | One rule shared by question generation and prep | Separate rules in Content and Prep |
| 2026-11-22 | **Questions record their anchors; prep only uses questions anchored in the child's enrolled source document** | Questions stay textbook-specific while facts and mastery are shared across sources | Questions tied only to facts |
| 2026-11-22 | **`SourceAnchor` is its own aggregate,** versioned and reviewed apart from the fact core; a question is live while its own version, its facts' cores and the anchors it was written from are live | One source can go live while another is in review; teachers on different sources of one fact don't conflict | Anchors inside the `Fact` aggregate (a draft anchor would make the whole fact a draft) |
| 2026-11-22 | **Fact-core edits are marked minor or material** when approved: minor keeps its questions live (queued for Gate 2), material takes them out until Gate 2 | A typo fix shouldn't pull questions; a changed meaning must | Always keep live; always take out |
| 2026-11-22 | **Ingestion runs automatically from upload to Gate 1,** per page version, through `ContentAI` submit/collect; results are recorded idempotently in any order and carry model, prompt version and cost. See [Content: ingestion pipeline](#content-ingestion-pipeline) | Batch results arrive out of order and hours later; teachers shouldn't wait on each other; re-extraction with better prompts stays possible | Curator-triggered steps; request/response AI calls |
| 2026-11-22 | **Pipeline rules:** spreads are split and unclear page numbers go to a curator queue; extraction sees neighbouring pages and an anchor may span two consecutive pages; reconciliation searches the same language and subject across all grades; pages are read and extracted before the index tree is confirmed and placed once it is; rendered page images for people, original PDF pages for the AI | User decisions | Blocking uploads on the index tree; per-grade matching; AI reading rendered images |
| 2026-11-23 | **Standards** replace the CAPS-only cross-reference: each standard has its own levels and mapping depth, no versions (a material revision is a separate standard), and is ingested through the same pipeline as a new source type. **Textbooks span editions.** **Exhibits** (crops) are linked to facts, not facts; sources are **open or closed**, and closed-source exhibits reach learners only through an uploaded open alternative. **Brand content licences** filter the catalogue by brand. See [standards, editions, exhibits and brand licensing](#content-standards-editions-exhibits-and-brand-licensing) | Future curricula (Cambridge, IEB) without redesign; no edition friction for parents; copyright protection by design; brands choose their content | CAPS hard-coded; editions chosen by parents; diagram crops shown to learners |
| 2026-12-05 | **Inbound adapters authenticate; use cases authorise.** Back-office server functions stay in `apps/backoffice` (bound to TanStack Start); they resolve the staff user and role and pass the actor in. Each use case enforces its own permission rule (e.g. only a system administrator grants brand licences) | One copy of each permission rule, next to the operation, valid for every entry point (server function, REST route, job, script); keeps `packages/core` framework-free | Role checks in each server function (repeated, easy to miss on a new entry point); server functions in `packages/core` (couples core to TanStack Start) |
| 2026-12-03 | **Series (reeks) is an entity; publisher dropped.** Every textbook belongs to one series (Platinum, Kollig, Via Afrika…), named as parents know it; back-office lists filter by series | Parents and curators think in series, not publishers; one publisher can run several series | Publisher on the textbook; series as a free-text value |
| 2026-11-24 | **Herskep met terugvoer (regenerate with feedback)** is a curator tool for candidates, facts and questions: the curator picks the parts to redo and writes feedback; the AI makes a new draft version of the same item (same ID) that goes back through review; single or batch; feedback stored with the version and usable as evaluation data | Faster than hand-editing when the AI misread an instruction; feedback improves prompts | Hand edits only |
| 2026-11-24 | **Content AI evaluation set and gate:** gold cases per AI task (about 30 varied pages, 3 tables of contents, one CAPS section; ~200 planted errors for the AI reviewer), labelled by correcting AI drafts with 5 pages from scratch; grows from curator corrections by one-click choice; a third held out; every prompt, model or pipeline change must pass before going live. See [TESTING.md › Content AI evaluation](TESTING.md#content-ai-evaluation) | AI review is the default reviewer, so quality must be measured, not assumed; prompt changes become evidence-based | Judging prompt changes by feel; relying only on production problem reports |
| 2026-11-24 | **Moderation belongs to Prep;** "teacher" is reserved for the deferred schools/teachers segment (future teaching-assistance features), not a staff role | Marking children's answers is grading, which Prep owns | Moderation in Content |
| 2026-11-23 | **Moderator role:** staff who mark children's answers against rubrics ("close" queue, grader agreement samples, grader evaluation set) are **moderators**; they see answer text without names or identifiers. No teacher role remains | Clear name for answer marking, distinct from content curation | Calling them teachers |
| 2026-11-23 | **Two back-office roles:** **content curator** (all content work, incl. review queues, spot checks, generation, standards, exhibits, reviewer mode) and **system administrator** (can do anything, incl. brand content licensing, settings, usage-limit flags); the teacher role is dropped and "teacher review" is now **curator review** | One person does most content work in year 1; fewer roles, less confusion | Separate teacher reviewer role |
| 2026-11-23 | **AI review is the default reviewer in year 1:** an independent AI check (different prompt, ideally a different model) reviews every fact candidate, anchor and question; confident → live, doubtful → curator queue; curator spot checks at a set rate measure the error rate; problem reports are the safety net; teacher review is a per-textbook or per-subject setting | Almost no teacher capacity in year 1; content must still go live before the pilot | Teacher review of every fact (blocks all content without reviewers) |
| 2026-11-23 | **Edition labels, standards in several languages, exhibit types, verbatim only from open sources:** pages identified by (textbook, edition label, page number), page ranges resolve against the main edition; one language-independent standard node with text per language; extraction down to content items where available; Standards as a module inside Content; exhibit type (diagram, table, chart/graph, map, photo, illustration, timeline, other) | No wrong page replacement across editions; Afrikaans and English textbooks share standard nodes; copyright | Separate trees per language; verbatim from any source |
| 2026-11-23 | **Generic usage limits module;** first limit: 300 written answers sent to a model per child per day; past it, the child's sessions stop for the rest of the day; first breach flags the child (any device, staff-only) and alerts a system administrator; the child's sessions stop for the rest of the day. See [Usage limits](#usage-limits-generic) | Protects against a compromised device or account and runaway inference cost; one mechanism for future limits | Per-device limits (a compromised account uses several devices); per-endpoint rate limiting only |
| 2026-11-23 | **Grading cost levers:** escalation trigger not narrowed until a quality baseline exists; escalation re-judges only the uncertain key points; prompt caching of fixed instructions; Peripheral facts escalate like others | Quality first, then tune from measured data; caching and partial re-judging cut cost without lowering quality | Narrow trigger or monthly escalation budget from day 1; skipping escalation for Peripheral facts |
| 2026-11-23 | **Rubric format version 1 (O5):** the evaluator judges each key point and code decides the Verdict; partial credit by weights, required points and thresholds; fill-in-the-blank uncertain band → Close; mechanical types marked by code only. See [Content: rubric format](#content-rubric-format-catalogue-contract-format-version-1) | Feedback per key point, teacher-checkable grading, re-marking without model calls | The evaluator classifies whole answers (no reasons stored); listing allowed subsets of points; sending uncertain blanks to the model |
| 2026-11-23 | **Grader stack:** Claude Haiku 5.5 primary (key-point judgements), Claude Sonnet 5.5 escalation when a required point is uncertain; TypeSafe Jev dropped (see TECH-STACK.md › Answer evaluation) | Jev classifies whole answers and can't judge key points; one vendor and one DPA | Jev primary with Haiku fallback (2026-11-16) |
| 2026-11-23 | **No vector index (O3):** reconciliation uses a shortlist (old page anchors, then same CAPS subtopic trimmed by key-term text search) and one cheap-model call per page; duplicate questions use one cheap-model call per fact per run; the `SimilarityIndex` port is dropped | About one cheap call per page instead of ~200,000 vector lookups plus per-candidate expensive-model judgements; no extra extension or embedding model to run | pgvector with a multilingual embedding model (Afrikaans quality unknown) |
| 2026-11-23 | **Pipeline retries (O4):** free steps retry automatically; AI steps retry automatically only for transient, usually uncharged failures; charged bad output waits for a manual retry; a source pauses after repeated failures; manual retries show the estimated cost | Control over AI spend; systematic failures are investigated, not repeated | Automatic retries on every step |
| 2026-11-23 | **Content open points resolved** ([CONTENT-CONTEXT.md › Open points](CONTENT-CONTEXT.md#11-open-points)): merge/split is material by default (questions held until Gate 2) unless marked minor; regenerated questions retire the old ones per fact once one replacement is approved and the run's drafts for that fact are resolved; teacher reviewers retire facts and resolve orphaned anchors, teachers and curators may retire questions; index tree corrections re-run placement | A changed fact's questions aren't drilled unchecked; a fact never loses its live questions; retiring knowledge stays with teachers | Always keep questions live; retire old questions as soon as one replacement is approved |
| 2026-11-23 | **The live catalogue is a stored projection** inside Content, updated from Review & Versioning events and rebuildable; liveness is stored and recalculated for dependants on each change; Prep gets page numbers and index nodes, never verbatim text or page images. See [Content: the live catalogue](#content-the-live-catalogue) | Simple, fast reads on the hot path; Incremental needs "study pages 12–14" | Liveness computed per query; index nodes only |
| 2026-11-23 | **Question generation runs take a fact selection across any sources,** decoupled from uploads; Gate 2 batches per run and source document; modes generate more and regenerate (old questions retired only after replacements pass Gate 2); verbatim means the anchor's text; rejected questions count as duplicates; mechanical rubrics derived by code; every model answer AI-checked. See [Content: question generation](#content-question-generation) | Curation takes weeks across many PDFs; sampling stays meaningful per textbook; facts never lose their live questions; exact, repeatable mechanical marking | Runs tied to uploads or one source; one batch per run; regenerate that retires old questions first |
| 2026-11-23 | **Placement is a separate, repeatable step** run when the index tree is confirmed or corrected; it splits pages at headings, is auto-approved, sends unclear cases to a curator queue, and anchors may go live before they are placed | Uploads and Gate 1 never wait for the tree; a person already confirmed the tree, so re-reviewing derived placement adds nothing | Blocking uploads or approvals on the tree; reviewing each placement |
| 2026-11-22 | **Review & Versioning:** one draft at a time per item; one Gate 2 batch per generation run (refined 2026-11-23: per run and source document); reviewers may approve their own edits made while reviewing; version state stored, dependency liveness computed. See [Content: review and versioning](#content-review-and-versioning) | No silent overwrites; a run is already one scope in one textbook; matches how Gate 1 works (AC-C10) | Parallel drafts with merging; batches per textbook; four-eyes on every edit |
| 2026-11-22 | **Fact links get their own version stream** (one `FactLinkSet` per fact, light review, minor/material applies) and stay **between facts**, independent of source; layout is only the extraction signal for *elaborates* | Link edits don't disturb wording; links describe knowledge, anchors describe presentation | Links inside the fact core; unversioned links; *elaborates* between anchors |
| 2026-11-22 | **Publish per item:** each fact, question or edit goes live as soon as its version is approved | Content reaches children as fast as teachers approve it; caching stays per item version | Catalogue releases per textbook |
| 2026-11-22 | **Extraction produces `FactCandidate`s;** a `Fact` and its `FactId` exist only after Gate 1 approval; paraphrases sit inside the `Fact` | Rejected drafts never consume IDs; reconciliation proposals have a natural home; the core fact model holds only approved knowledge | Draft facts in a draft state (IDs for rejected drafts, review state inside the core model) |
| 2026-11-22 | **The "duplicates" fact link is dropped;** restatements become additional anchors on one fact | One fact, one mastery record; no link semantics to share | Keeping a duplicates link alongside anchors |
| 2026-11-24 | **Family → Account.** An Account is the customer, a higher-order construct whose holder is an individual today and may be an organisation later; Users belong to it as members with a role (Parent, Child; later e.g. Teacher); at most 3 Child members. A Child member's grade, school and subjects live in a separate `LearnerProfile` aggregate | Generic enough for companies, schools and tutors later; roles instead of fixed "parent/child" types; school edits don't serialize the account | "Family" (household-only); grade and subjects inside the Account aggregate |
| 2026-11-24 | **Identity & Access speaks of Users;** "account" means only the customer account; account linking → identity linking; staff roles → permissions | One meaning per word across contexts | "Account" for both sign-in identity and customer |
| 2026-11-24 | **New Marketing bounded context** with internal packages Campaigns, Acquisition, Ad platforms and Reporting. Owns marketing campaigns per school term (phases), partners, landing links, touchpoints, attribution, ad-platform integration and marketing/sales-ops reporting | A new language (spend, touchpoint, attribution, phase) that changes for its own reasons; a context is named after its capability, not one entity | "Campaign" as the context name (collides with ad-platform campaigns and organic acquisition has no campaign); attribution inside Family or Billing |
| 2026-11-24 | **Billing & Campaigns → Billing; its `Campaign` becomes `Offer`.** Partners, landing links, codes and partner reporting move to Marketing; the discount, discount period and fee reversion stay in Billing; Marketing refers to an Offer by ID | "Campaign" meant three things; *where families come from* (Marketing) is separate from *what they pay* (Billing) | Keep partners in Billing; move discounts to Marketing |
| 2026-11-24 | **Billing publishes subscription lifecycle facts:** `SubscriptionStarted` (exactly once, first successful payment), `SubscriptionCancelled`, `SubscriptionSuspended`, `SubscriptionReactivated`; plus `CheckoutStarted` for funnel reporting | `AccessGranted` doesn't equal a sign-up (it also fires on reactivation); the ad platform and reporting need explicit facts | Inferring sign-ups from `AccessGranted`; exposing subscription status |
| 2026-11-24 | **Ad-platform signals (Meta, Conversions API):** `Subscribe` on `SubscriptionStarted`; custom `SubscriptionCancelled` / `Suspended` / `Reactivated` from day one; `InitiateCheckout` on `CheckoutStarted`; **all sent from Slaag's server, no browser tag (no Pixel)**; daily upload of **every Parent user's hashed email** per audience segment. Never child data; disclosed in the privacy notice, with no consent checkbox or opt-out (revised 2026-11-24) | Optimise ads on real sign-ups; retarget checkout drop-offs; lifecycle data ready for future targeted campaigns; exclude active subscribers | Paid ad-management connector; optimising on clicks; account-holder email only |
| 2026-11-24 | **Partners and offers move after launch (D8); landing links and codes stay in the launch** | Partners are no longer a key channel and Term 1 runs with no offer; frees build time before February and removes the riskiest billing step (recurring amount change) from the launch path, while the campaign keeps tracked links and codes | Build all partner and offer features by launch; drop landing links too |
| 2026-11-24 | **Free ad-platform Marketing API** for the spend import (weekly report), first as a repo script, later as `AdInsightsSource` | No connector fee; the money goes to ad spend (user decision) | Paid connector (~$49/month); manual CSV export |
| 2026-11-22 | **"Inbound adapters" and "outbound adapters"** name the two halves of the adapter ring; our own apps go through inbound adapters like any outside caller, as one thin translation step | Names the direction of each edge; the Android app runs on untrusted devices with old versions in use, and several channels share one set of use cases | "Delivery" (doesn't say inbound), "driving/driven adapters" (less obvious), "interface layer" (clashes with TypeScript `interface`), "gateway" (usually means outbound) |
| 2026-11-26 | **One subscription per product for life; payment through a billing account with payment mandates.** `Subscription` per (billing account, product), reused on reactivation; `BillingAccount` per account and brand owns the live **payment mandate**, billing day and **payment standing**; `Charge` with one line per subscription; Access per product. One product (Prep) at launch; second products deferred (D9) | Rules such as "started once", "discount once" and remaining discount months stay in one aggregate; future products can be billed in **one charge** (one transaction fee, one card); moving payment state out of the subscription after launch would rework the riskiest pilot code with live money | One subscription per brand membership holding payment state (refactor when a second product comes); a new subscription per checkout (cross-aggregate rules) |
| 2026-11-26 | **"Payment mandate"** names one recurring-billing authority at the provider; "provider subscription" retired | "Subscription" keeps one meaning; "agreement" was too vague | Provider agreement, payment arrangement |
| 2026-11-26 | **Cancelling ends the mandate at the provider at once;** resuming before the paid month ends is a new checkout with the first collection on the next billing date | No surprise charge if a month-end job fails; no double charge for the paid month | End the mandate at month end with a one-click undo; no undo |
| 2026-11-26 | **Refunds:** 7-day cooling-off refund of the first charge by a system administrator (subscription cancelled at once), recorded in Billing; refunds made in the provider portal in year 1. **No Slaag invoices** in year 1; the provider's receipt is the parent's record | ECTA cooling-off; few refunds expected; no VAT registration yet | Self-service refunds; Slaag tax invoices from day 1 |
| 2026-11-26 | **Standard fee changes move every subscriber** on standard terms after 30 days' notice, through the shared amount-change process | One price list; reuses offer reversion's mechanism | Grandfather existing subscribers |
| 2026-11-26 | **Billing notices are their own published event** (`BillingNoticeDue { kind }`) for Notifications; arrears are not collected on reactivation | Notifications needs overdue, card-expiring and confirmation notices without seeing the state machine; a suspended month was not used | Notifications reading subscription states; collecting arrears |
| 2026-12-02 | **Failed collections and suspension are detected by collection checks** (the provider's subscription status after each billing date, daily while Overdue), not by failure notifications | The sandbox spike couldn't show failure or final-retry notifications and the product owner chose not to ask the provider; the status check was confirmed and is enough to tell success, failure and pause | Rely on failure ITNs; ask the provider first |
| 2026-12-02 | **No card details and no card-expiry warnings** (AC-A21 card line, AC-A24/A25 withdrawn) | The provider shares neither; its own card-update page shows the masked card | Store card details from our own checkout (we never see them) |
| 2026-12-02 | **Second products: free until the next billing date, then an amount change; once-off purchases through their own checkout; no tokenisation agreements** | Ad-hoc charges on a subscription token always take the recurring amount; the target market expects an explicit checkout for each purchase | Ad-hoc pro-rata charges; stored-card (tokenisation) payments |
| 2026-12-09 | **Inbound adapters receive use cases through the composition root** (`deps.content.mergeFacts(...)`), not by importing them | Costs nothing in the modular monolith, matches how ports are passed in, and makes a future split of Content into its own service a change to the composition root only (an in-process application object replaced by a `ContentClient` with the same shape). Alternative rejected: importing each use case directly, which would mean editing every server function at a split. See CONTENT-MODULE-STRUCTURE.md |
| 2026-12-09 | **Shared ports have shared adapters; contexts supply their repository builders** | `DrizzleUnitOfWork`, outbox publisher and relay, pg-boss job queue and clock live in `packages/core/src/shared/adapters/`; each context exports a `repositories(tx)` builder (Content: `contentRepositories`) that the composition root hands to the unit of work, so `shared/` imports no context |
| 2026-12-09 | **Content AI is multi-provider from the start:** `ContentAI` is implemented by a routing adapter over one adapter per provider; an `AiRoutingTable` routes each task kind to (provider, model, prompt version), with an optional shadow route sampling real tasks; one output schema per task kind shared by all providers; provenance records the provider | To compare providers per task and find the best cost for the quality. A route can only be set to a configuration that passed the Content AI evaluation; shadow results are never applied. Adding a provider is a new adapter folder, no use case or domain change. Each provider must be added to the processor list before use (textbook pages are sent to it) |
| 2026-12-09 | **One PostgreSQL schema per bounded context** (`content`, `prep`, `account`, `identity`, …, plus `system` and `pgboss`); no table prefixes; enforcement by code now, a database role per context prepared for later | Clear ownership in the database, tooling groups a context's tables, a later split can move one schema, and database-level enforcement can be added without moving tables. Alternatives: table-name prefixes (weaker, nothing for the database to enforce); per-context connection roles now (one pool per context; deferred until there's a reason) |
| 2026-12-09 | **Relational by default; JSONB only for question bodies, catalogue snapshots and AI records** | Fact cores, anchors and links stay relational: importance feeds effective importance, and merges must find every link pointing at a fact, which needs indexed rows. Question bodies vary by type (options, sequences, rubric key points), so JSONB avoids per-type tables; catalogue snapshots make Prep's hot-path read one indexed query; AI records change shape with prompts. Rejected: JSONB bodies for every version (links and importance would be hard to query), and whole aggregates as JSON (loses constraints and safe concurrent edits) |
| 2026-12-09 | **Each app owns its server functions; use cases and contracts are shared** | `apps/web` and `apps/backoffice` serve different audiences (customer vs staff authentication, data shown, public exposure), so a server function is never shared between apps even when both call the same use case. Shared: use cases (`packages/core`), Zod contracts (`packages/contracts`), small helpers |
| 2026-12-09 | **Server-function authentication as TanStack Start middleware; composition root server-only** | `staffAuth` middleware resolves the actor once and puts it on the context (middleware authenticates, use cases authorise). The composition root is an ordinary server-only module, never in the browser bundle |
| 2026-12-09 | **Back-office support functions extend the same app** | Customer support (for example login recovery) is added as `server/support/` and `routes/support/` calling Identity & Access and Account use cases through the composition root; a future staff role (support agent); support actions audited, no password visibility, acting as a customer avoided or tightly limited. Not built yet |
| 2026-12-09 | **A `system` schema for cross-cutting technical tables** (outbox, usage limits, later an audit log and similar), replacing the separate `shared` schema | One place for generic modules that belong to no business context. Not `platform` (confused with the Platform Config context) or `core` (confused with `packages/core`). With database-level enforcement later, every context role gets insert on `system.outbox` |
| 2026-12-10 | **January 2027 is early access, not a closed pilot:** public and paid from the first campaign, checkout limited to supported textbooks, opened by the release gate in PRD AC-L1b | Matches the campaign plan (no pilot or waitlist); AC-E9 can only be measured on real answers | A closed, invite-only pilot before public checkout |
| 2026-12-10 | **The live catalogue is updated in the same transaction as the change**, not by an outbox handler (Content design review R4) | Hides, retirements and licence revocations must take effect at once; Content and its catalogue share one context and database | Outbox-driven projection with a freshness target |
| 2026-12-10 | **Back-office queries authorise too; the app never gets answers early** (Content design review R15): read-only back-office screens check the staff role; jobs run as a named system actor; every catalogue call takes the brand from the signed-in session; problem reports carry the reporter and serving session; Prep sends the model answer only after answering and never sends the rubric | Queries bypass use cases, so nothing else checks them; a bundle passed straight to the app would leak answers | Authorisation in use cases only |
| 2026-12-10 | **Private and public media are separate** (Content design review R16): uploads, page photos and closed crops in a private R2 bucket, never on the CDN, opened by staff through short-lived signed links; only open, approved exhibits are copied to the public bucket behind the CDN and are deleted and purged when hidden, retired or closed | Page photos and closed crops must stay staff-only (AC-C24); content-hashed CDN files otherwise stay cached forever | One bucket and CDN for everything |
| 2026-12-10 | **Content's concurrency rules are database-enforced** (Content design review R17): rows 19–23 in Paths that must not race; problem-report holds need 3 different accounts; race tests run against real PostgreSQL with two connections | These operations span several rows or aggregates, so a version check on one aggregate isn't enough | Relying on per-aggregate version checks only |
| 2026-12-10 | **Three Content entry points; performance before modularity** (Content design review R19): `@slaag/core/content` (published catalogue, any context), `/server` (composition roots only), `/worker` (`apps/worker` only), enforced by package exports and a lint rule. Good modularisation, but performance comes first: one process, one database, in-process calls and shared transactions where needed. The 2026-12-09 claim that splitting Content into its own service would only change the composition root is withdrawn | The single barrel let any context build Content's whole application; a real split would also need service authentication, network errors, latency, events and a new way to keep the catalogue in step | Keeping one barrel; designing for a future split |
| 2026-12-10 | **Context-scoped Unit of Work; only success commits** (Content design review R20): each context's Unit of Work exposes only its own repositories, the outbox publisher and the job queue; an error `Result` rolls back like a throw; jobs and events are written in the same transaction; no provider, storage or email calls inside a transaction; failure-injection tests on real PostgreSQL | A shared Unit of Work let one context write another's tables, and returned errors would have committed partial work | One shared Unit of Work exposing every context's repositories; rollback only on throw |
| 2026-12-10 | **Content dependency lookups and size limits** (Content design review R21): indexed link tables from question versions to facts, anchors and exhibits; page ranges and index-tree paths indexed; edits load only the live version and open draft; catalogue rebuilt one textbook per transaction; limits of 50 per comparison list, 200 facts per generation run and 500 items per background batch | Question bodies are JSONB, so finding dependants would otherwise scan every question; unbounded steps can lock the shared database | Searching inside JSONB; whole-catalogue rebuild with a switch-over |
| 2026-12-10 | **Stable index-node and standard references** (Content design review R22): index nodes may share one boundary page, split by heading position; node IDs survive rename and move, and split, merge and delete are recorded so stored scopes re-resolve live; the first standard document creates the tree and later documents only add text or propose nodes; one language per fact, enforced in the domain | Prep stores selected nodes and re-resolves them live; several documents write into one standard tree | Freezing a scope's facts when the assessment is added; letting every import reshape the tree |
| 2026-12-10 | **One question-type table; no link loops** (Content design review R23): CONTENT-CONTEXT.md §4.4 lists every early-access type with its marking and Gate 2 route (match term to definition sample-reviewed); loops of *elaborates* or *part of* links are refused; rubric key points cite only the question's own facts | Docs disagreed on matching, ordering and diagrams; a loop would make Prep wait forever for a keyword fact | Per-document type lists |
| 2026-12-10 | **Content AI budget and limits** (Content design review R24): a monthly budget for all Content AI work, set by a system administrator (80%: alert, side-by-side samples stop; 100%: no new sends); ≤ 20 tasks at the provider; Content's worker ≤ 5 database connections; load test includes ingestion during the learner peak | Only per-run estimates existed; ingestion shares the database and server with learners | A cost cap per run only |
| 2026-12-10 | **Google Drive is the store for original PDFs; retention for generated files** (Content design review R25): no Slaag copy of PDFs and no reliance on Drive revisions (never overwritten or deleted once registered; checksum recorded); generated images in R2, unreferenced ones deleted after 60 days; raw AI outputs kept 12 months; database backup window 35 days | Drive expires old revisions; a restored database must never point to a deleted image | Copying every PDF into Slaag storage; a second backup of R2 |
| 2026-12-10 | **Content code structure and first build step** (Content design review): the shared kernel is the domain's only outside import; shared definitions live in the domain and `public/` re-exports them; AI task schemas live beside the `ContentAI` port; each app wires only what it uses; the first Content build step is a vertical slice from candidate approval to a brand-aware Prep scope read on the real database and queue | Proves the rings protect real rules before the full file tree is built | Scaffolding the whole tree up front |
| 2026-12-10 | **Content AI evaluation set and gate dropped:** a system administrator switches Content AI routes freely; people judge suitability from production signals per route (spot-check error rate, curator edit and reject rates, problem reports, AI-reviewer doubt rate, cost), optionally with side-by-side samples from a second route (Content design review R14; replaces the 2026-11-24 evaluation set and gate) | Building and labelling a gold set before the first textbook costs more than it returns at this scale; curator review and spot checks already measure quality on real work | Gold evaluation set with a pass gate per route |
| 2026-12-17 | **A child is a User; a linked device is one of its sign-in methods** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md)): one kind of principal (User + sign-in method); a linked device registers a **non-exportable device key pair** and signs the child in in the background (the server holds only the public key); a child sign-in policy allows only linked devices in year 1; Google is one method for parents and staff, with staff rights coming only from staff permissions in the back office | Children may later need to sign in on devices a parent didn't link; a new child sign-in method must not remodel identity. A key pair can't be copied off the device and the server holds nothing that signs a child in | Two principal types (parent, child device), which would need remodelling for any other child sign-in; an opaque bearer secret (copyable from storage or a cookie); platform passkeys (sync to the parent's devices and need a user gesture); a separate staff Google method (mixes how someone signed in with what they may do) |
| 2026-12-17 | **Parent invitations and the account owner belong to Account** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I8): Account issues, expires (7 days) and accepts an invitation when the signed-in User's verified email matches; Identity only signs the invitee in | An invitation creates a membership with a role, which is Account's model; Identity stays free of accounts and roles | Invitations in Identity & Access (would need to know accounts, roles and the owner) |
| 2026-12-17 | **Leaving child mode on Android: the parent's token is locked behind biometrics** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I9): in child mode the app holds only a child credential (*since 2026-12-19 a stateless hand-over token*) and the parent's token encrypted with a Keystore key that needs a biometric or screen-lock check; no secure screen lock → the parent's sign-in ends and leaving means signing in again. The web keeps a child-mode flag on the parent's sign-in, left by signing in again | Meets AC-A11 with the least new security code; the server never sees biometrics, and a child holding the phone has no usable parent credential | Child mode held on the server and unlocked by a biometric-gated signature (more to build); signing in again on Android every time (poor for frequent hand-overs) |
| 2026-12-17 | **Child mode covers all the account's children; parent sign-in lifetimes** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I10, I11): in child mode a child switches to a sibling by tapping their name with no parent sign-in or unlock; parent sign-ins last 30 days on the web (extended on use) and until sign-out on Android, and all end on password reset and erasure | Siblings must be able to share the parent's device while the parent is away | Parent unlock between children |
| 2026-12-17 | **Staff sign-in is generic** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I12): staff use the same methods as parents (Google with any account, or email and password) on the back office's own sign-in; access only through staff permissions, invited by email and bound to a verified address | No Google Workspace; keep staff sign-in independent of any one provider | Google-only staff sign-in restricted to a Workspace domain |
| 2026-12-18 | **No two-step verification for staff for now** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I13, Debt Ledger D11) | Owner decision: keep early-access staff sign-in simple | Authenticator-app codes for all staff, or for system administrators only, from launch |
| 2026-12-18 | **Link-code attempts limited through the Usage Limits module** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I14): 10 failed attempts per 15 minutes per IP address and per installation ID, then blocked for 1 hour, no staff alert; the module gains fixed-length windows, a block period, a per-limit alert switch and IP and installation subjects | One mechanism for every limit, as the module was designed for | A separate counter table in Identity; staff alerts on every breach |
| 2026-12-19 | **Identity details confirmed** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I15–I18): email-address changes are handled by support in early access; at most one live link code per child (a new code supersedes the old); verification, password-reset and re-authentication emails are sent by Notifications in the brand's look and language, not by the sign-in provider; one device key per child on a device | Keep early access small; one email pipeline for brand and language; revoking one sibling never affects another | Self-service email change; several live codes per child; provider-sent emails; one key per installation |
| 2026-12-19 | **A revoked device can't start a new prep session** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I20): Prep checks the child's sign-in method is live when a session starts; requests stay token-only, so removal takes effect within 30 minutes. PRD AC-A12 reworded to "within 30 minutes" | Narrows the 30-minute gap where it matters, at one lookup per session | A lookup on every request (load, rejected 2026-11-16); no check at session start |
| 2026-12-19 | **Identity: stale browser links, password strength, actor shape** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I21–I23): the parent's device list shows "last seen", with no automatic expiry; passwords at least 8 characters and not a common password; separate `parent` and `child` actors replace `customer` | Parents remove old links themselves; 8 characters with a common-password check is enough for parents; parent-only rules (owner, fresh sign-in, children) need the account on the actor | Automatic expiry of unused links; a 10-character minimum; one `customer` actor with a role |
| 2026-12-19 | **Identity & Access design review** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I24–I33). Main points: (1) a Google sign-in on an **unverified** email deletes any password method on that User, so nobody can take over an account by registering the address first; (2) re-authenticating with Google forces Google to ask again (a silent Google sign-in never counts as fresh), and on Android a Google-only parent uses the emailed code; (3) **Account** decides what account deletion erases: `AccountErasureDue` lists the children and the Users with no other membership. Also: SameSite cookies and Origin checks; brand checks on link codes and child tokens; registration never reveals whether an email is known; `UserRegistered` means only "new User"; the User keeps only a child marker; one parent's-app method for child mode on web and Android; staff set a password from their invitation email (no open sign-up) | Closes an account-takeover path and makes "fresh sign-in" mean something for Google users; keeps Identity free of accounts while erasing the right Users | Linking Google onto an unverified password account; counting a silent Google sign-in as re-authentication; Identity asking Account during erasure (reverses the dependency) |
| 2026-12-19 | **Child mode is stateless** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I41): handing over gives the client a signed hand-over token listing the account's children; requests carry 30-minute child access tokens renewed from it; the server stores nothing about hand-overs. Cut off by membership and Access (resolver) and by a new *sign-ins ended at* time on the parent's User (sign out everywhere, password reset, erasure). On the web, handing over ends that browser's parent sign-in. Replaces the ChildModeHandover aggregate and the web child-mode flag | Owner: child mode must behave like a stateless session; one mechanism on web and Android; nothing to lose or migrate across restarts | ChildModeHandover with per-child device keys (stored record, more to build); a child-mode flag on the parent's sign-in |
| 2026-12-19 | **No step-up for Android Google sign-ins** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I42): a parent signed in with Google in the Android app counts as freshly signed in for sensitive actions (AC-A1d); the emailed re-authentication code is removed. Rejected: an emailed one-time code for Google-only Android parents (extra email flow and secret-carrying event for a rare action). Accepted risk: an unlocked parent phone outside child mode. |
| 2026-12-19 | **Back-office invitations for existing Users** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I43): inviting an email that already has a password or Google sends "sign in with your existing details", with no set-password link, so an invitation can't replace an existing password. Use case renamed `InviteBackOfficeUser`. |
| 2026-12-19 | **Signing-key rotation** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I44): hand-over tokens are re-signed with the current key on each renewal, and a retired key is accepted for them for 30 days (access tokens: 30 minutes), so rotating keys doesn't end child mode. Use case `PurgeExpiredCodes` is now `PurgeExpiredSecrets` and also deletes expired device challenges. |
| 2026-12-19 | **Token signing technology** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I45): child access tokens and hand-over tokens are JWTs signed with Ed25519 through `jose`, with key IDs for rotation; keys are runtime secrets, independent of the hosting platform. Rejected: a shared HMAC secret. Port `DeviceTokenSigner` renamed `TokenSigner`. |
| 2026-12-19 | **Linked devices are independent of parent sign-ins** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I46): only unlinking, removing the child or deleting the account ends a child's linked device; a parent's password change, sign-out everywhere, removal or erasure never does, and a suspension blocks prep without unlinking. |
| 2026-12-19 | **Cross-brand sign-in decided** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I47, was O-I6): one shared identity, a separate sign-in per brand domain (one sign-in-provider instance per brand over the same tables), no single sign-on for now. Rejected: a central sign-in domain with redirects. |
| 2026-12-21 | **Sign-in scope** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I48, Identity review finding 1): every sign-in is stamped at creation with its brand and app, or the back office, and refused outside that scope; the actor carries the sign-in ID, method and app. |
| 2026-12-21 | **Fresh Google sign-in proof** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I49, review finding 2): web re-authentication with Google requires `auth_time` in Google's ID token (`prompt=login`, `max_age=0`), the same linked Google account and the same sign-in; missing evidence is refused. First build task: prove Better Auth exposes `auth_time`. |
| 2026-12-21 | **Getting back from child mode** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I50, review finding 3): Android biometrics or screen lock; web password or Google, where a remembered Google account may sign the parent back in (accepted risk), but such a sign-in is never fresh for sensitive actions. The client clears parent traces on hand-over. |
| 2026-12-21 | **Unproven email credentials** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I51, review finding 4): no sign-in or onboarding until the email is proven; one email-proven step for verification link, Google and reset; a User with Google can't add a password. |
| 2026-12-21 | **Entering a brand** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I52, review finding 5): a signed-in User with no membership in a brand gets a no-membership actor limited to onboarding and invitations; Account's idempotent `EnterBrand` decides; `UserRegistered` is information only. Users stay shared across brands. Account context to define `EnterBrand`. |
| 2026-12-21 | **Route policy** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I53, review finding 6): accepted credential and request checks per route family (cookie routes POST + Origin; mobile API bearer only, cookies ignored; anonymous linking rate-limited; provider callbacks and emailed links through one-time checks); mixed parent and child credentials refused. |
| 2026-12-21 | **Removed parents** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I54, review finding 7): hand-overs check the issuer is still a parent of the account (and was when issuing); `ParentRemoved` cancels their unused link codes; devices they linked keep working. Account must publish `ParentRemoved` and expose when each parent joined. |
| 2026-12-21 | **Hand-over context** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I55, review finding 8): child mode opens on a profile picker with no child picked; `isSignInMethodLive` takes the whole child actor; token claims checked at renewal, live facts at renewal and prep-session start; web hand-over expiry slides, original issue time fixed. |
| 2026-12-21 | **Unlink racing a session start** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I56, review finding 9): a start counts once Prep saves it; one that passed the liveness check before the unlink is allowed and ends within 30 minutes; starts carry a client ID so retries return the same session; an unanswerable check starts nothing. Prep must make session start idempotent by that ID. |
| 2026-12-21 | **Suspension versus unlinking** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I57, review finding 10): earlier work is answers from prep sessions accepted before the suspension; suspended children may only sync those; unlinking wins over suspension; only an explicit server answer deletes data on a device. Prep must accept that sync from a suspended child. |
| 2026-12-21 | **Link-code races** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I58, review finding 11): one live code per child and brand by a partial unique index; issue, redeem and child-removal cleanup lock the child's User and refuse a removed child; a retried redemption from the same device returns the existing link. |
| 2026-12-21 | **Device records on account deletion** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I59, review finding 12): all of the deleted account's children's device records in that brand are deleted, even for children who survive elsewhere; unknown links answer "not linked"; a bare deleted-link marker stops late events restoring them. |
| 2026-12-21 | **Erasure ordering** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I60, review finding 13): Account ends memberships first, decides `usersToErase` per User under a lock, reserves listed Users until `IdentityErasureCompleted { deletionId }`; the event carries a sealed, temporary email copy for the final email and audience removal (deleted once delivered, at most 7 days). |
| 2026-12-21 | **Last system administrator** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I61, review finding 14): only active administrators count; every permission writer (invite, change, bootstrap, erasure) shares one lock and audit; an account deletion never erases a User who has back-office permissions. |
| 2026-12-21 | **Independent UserId; provider writes that repair themselves** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I62, review finding 15): Slaag's `UserId` is generated by Slaag, never the sign-in provider's ID; parents and staff reference the provider's record through `signInProfileRef`. `RegisterUser` is idempotent and transactional with its event; a profile without a User is repaired on first sign-in. |
| 2026-12-21 | **Identity email events** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I63, review finding 16): one event per kind of email with brand and language from the causing request; Notifications checks validity just before sending; secret-carrying events deleted once delivered or after the last failed retry. |
| 2026-12-21 | **Shared-device picker** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I64, review finding 17): each link stores its ID, child, key and last-seen name on the device; names refresh only through that link's signed-in request; nothing lists children by installation ID; one active child per browser; the device list carries a stable link ID. |
| 2026-12-21 | **Challenge and token formats** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I65, review finding 18): challenges issued per link; one versioned signed format shared by Android and browser with common test samples; challenge consumed with the link check in one transaction; tokens carry a purpose claim. |
| 2026-12-21 | **Link-code attempt limit** ([IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) I66, review finding 19): slots reserved atomically before lookup (hard ceiling of ten), blocks keep their own end time, Cloudflare client IP trusted only from Cloudflare, every unusable code counts, counters unavailable means refuse; Better Auth rate limits stored in the database. Usage Limits module needs reserve-and-refund. |
| 2026-12-21 | **Identity review completed** ([IDENTITY-LOGICAL-DESIGN-REVIEW.md](IDENTITY-LOGICAL-DESIGN-REVIEW.md)): all 20 findings settled with the owner as I48–I67. Early build checks: Better Auth exposes Google's `auth_time` (I49), its hooks' transaction boundary (I62) and database-backed rate limits (I66). |
| 2026-12-26 | **Schema ownership separated from grants** (Identity module-structure review finding 13): the migration role owns all schemas and tables; context roles only receive grants; pg-boss and the outbox relay will need their own role when roles are switched on (Content's `0001_context_roles.sql` checked: correct grants, those two gaps noted). |
| 2026-12-26 | **Notifications design** ([NOTIFICATIONS-CONTEXT.md](NOTIFICATIONS-CONTEXT.md) N1–N20, [NOTIFICATIONS-MODULE-STRUCTURE.md](NOTIFICATIONS-MODULE-STRUCTURE.md)). Accepted by the owner 2026-12-27. It changes two earlier decisions, here and in TECH-STACK: other contexts only publish events and there is **no published `notify()`** (N2; Published interfaces, S7), and **Notifications' own tables are the sending queue**, with pg-boss only for scheduled jobs (N4). Decided by the owner 2026-12-27: a push carries only the child's first name and score (O-N1); billing emails only to the account owner (O-N2); no quiet hours in v1 (O-N3); no email at the prep session time (O-N4). Open for the owner: O-N5, O-N6. |
| 2026-12-27 | **A fee change needs proof of notice** (NOTIFICATIONS-CONTEXT.md N24, BILLING-CONTEXT.md B15; Notifications review finding 4): Notifications reports each fee change email's outcome to Billing; without an email accepted at least 30 days before the billing date, the account keeps the old fee and is notified again. Scheduled at least 37 days ahead. The overdue notice's deadline counts from the failed payment. |
| 2026-12-27 | **One billing email per failure episode and kind** (NOTIFICATIONS-CONTEXT.md N25, BILLING-CONTEXT.md B16; Notifications review finding 5): recognised by Billing's `noticeId`, checked with Billing just before sending, never repeated automatically; an administrator may resend after a warning when the first outcome is unknown. |
| 2026-12-27 | **Order and address lifetime of the deletion emails** (NOTIFICATIONS-CONTEXT.md N26; Notifications review finding 6): the last email waits up to 24 h for the first; the sealed address is kept until the last email, at most 30 days instead of 7 (changes the 2026-12-21 "Erasure ordering" entry); Account warns staff on day 7 and 21. The privacy notice says "up to 30 days". |
| 2026-12-27 | **Erasure in Notifications** (NOTIFICATIONS-CONTEXT.md N27; review finding 7): a marker (account ID and brand, 90 days) stops late events from bringing data back; `AccountErasureDue` gains `membersLeavingBrand`, so a parent's mutes and phones go only if they belong to no other account in that brand. |
| 2026-12-27 | **Notifications review completed** ([NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md)): all 14 findings settled with the owner as N21–N34. Besides the entries above: provider reports reduced on arrival and used whenever they arrive (N21, N22); a "dispatching" mark before sending (N23); a digest per brand (N28); taps check access again (N29); five-minute alerts first and measured (N30); prep session revisions, a requirement for Prep (N31). |
