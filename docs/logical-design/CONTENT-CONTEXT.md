# Content Context

Logical design only: technology-neutral. Components are named by role; technology choices live in [../TECH-STACK.md](../TECH-STACK.md). Requirements: [../PRD.md](../PRD.md) (AC-C1…C31). Decisions and rationale: [ARCHITECTURE.md](ARCHITECTURE.md), sections *Content: facts, anchors and lineage*, *ingestion pipeline*, *question generation*, *the live catalogue*, *review and versioning*, and the Decision Log.

This document is the **inventory** of the Content context, from a source document arriving to content being **ready for consumption** (live in the catalogue): its modules, domain layer, application layer, ports, inbound and outbound adapters, and the published interface Prep uses. It adds no new decisions; where something is still open it is listed in [Open points](#11-open-points).

---

## 0. Roles

| Role | May do |
|---|---|
| **Content curator** | All content work: register sources and standards, uploads, review queues (candidates, anchors, links, questions, problem reports), spot checks, question generation, exhibits and open alternatives, reviewer mode, retiring facts and questions |
| **Moderator** | Marks children's answers against rubrics ("close" queue, grader agreement samples, grader evaluation set); sees answer text without names or identifiers. Works in Prep's marking tools, not on content |
| **System administrator** | Anything, including brand content licensing, settings and usage-limit flags |

"Actor" columns below name the least-privileged role; a system administrator can always act too. **Each use case enforces its own role rule** on the actor it is given; inbound adapters only authenticate. In AI review mode, "Curator" approvals happen for items the AI check doubts or samples for spot checks.

## 1. Scope

| In scope | Out of scope (other contexts or later) |
|---|---|
| Source documents and their index trees; uploads, pages and page versions; AI reading, extraction and reconciliation; fact candidates; facts, anchors and links; Gate 1 and light review; question generation; Gate 2; versioning, holds and retirement; problem reports received from Prep; the live catalogue and its published interface | Using content in prep (Prep: `PrepPlan`, `Importance`, `Mastery`, `Marking`); mastery carry-over on merge/split (Prep's `Mastery`, from Content's lineage events); staff sign-in and roles (Identity & Access); bulk importance edit per index node (D6); full coverage dashboard (D7); "label the diagram" questions (D3) |

---

## 2. Modules inside the context

One bounded context, eight modules. **Modules are a way of organising the files, not walls between them** (design review R18): inside Content, a module may use another module's domain types. CI enforces two things only: the **layer rule** (domain imports nothing outside the domain; application imports only domain and ports) and **Content's outer boundary** (other contexts use only the published catalogue). Each type has exactly one owning module.

| Module | Owns | Main types |
|---|---|---|
| **Sources** | What came in and where it sits | `SourceDocument` (type: textbook), `Series`, `IndexTree`, `Upload`, `Page`, `PageVersion` (including its pipeline and placement status), `BrandContentLicence`, `Openness` |
| **Standards** | Curriculum standards such as CAPS | `Standard`, `StandardNode`, `StandardNodeCandidate` |
| **Ingestion** | Turning page versions into facts: extraction and reconciliation | `FactCandidate`, `ReconciliationProposal`, `ReconciliationOrder`, importance proposals |
| **AI work** | Which AI handles which task, and every AI task sent | `AiRoutingTable`, `AiTask`, provenance, retry policy (used by ingestion, generation and review) |
| **Fact model** *(core domain)* | What is true, where it appears and how much it matters | `Fact` (core + lineage), `SourceAnchor`, `FactLinkSet`, `Exhibit` |
| **Question bank** | What is asked and how it is marked | `Question` (+ `ModelAnswer`, `Rubric`), `GenerationRun`, `ReviewBatch`, `ProblemReport` |
| **Review & Versioning** *(generic)* | Version state and holds for any versioned item | `VersionedItem<T>`, `Version<T>`, `Hold`, edit impact, reviewer mode, review policies, `SpotCheck`. Content-specific steps (merging at Gate 1, retiring replaced questions, re-pointing questions) stay in the module that owns the item |
| **Catalogue** | The live, consumable view | Live catalogue (one row per live anchor), `ContentCatalogue` (published interface) |

Dependency direction between modules: Sources ← Ingestion → Fact model ← Question bank; Standards is used by Sources and Fact model; AI work is used by Ingestion, Question bank and Review; Review & Versioning is used by Fact model and Question bank; Catalogue is **updated in the same transaction** as every change that affects liveness (R4) and is never read by the other modules.

---

## 3. Layers and code shape

The four rings from [ARCHITECTURE.md › Layer Map](ARCHITECTURE.md#layer-map--dependency-rule), applied to Content. Dependencies point inward only.

```
content/
  domain/                 ← ring 1: no I/O, no framework
    sources/              SourceDocument, IndexTree, Page, PageVersion, PlacementPolicy, PageQualityPolicy
    ingestion/            FactCandidate, ReconciliationProposal, pipeline state rules
    facts/                Fact, SourceAnchor, FactLinkSet, lineage rules, ImportanceProposalPolicy
    questions/            Question, GenerationRun, GenerationDefaultsPolicy, MechanicalRubric
    review/               VersionedItem, Version, Hold, ReviewBatch, ProblemReport, review policies
    catalogue-contract/   effectiveImportance, rubric format, LiveQuestion/FactRef shapes (published language)
  application/            ← ring 2: use cases, query services, ports
    use-cases/            one file per command (section 6)
    queries/              back-office query services (section 6.12)
    ports/                interfaces owned here (section 7)
  adapters/               ← ring 3
    inbound/              back-office server functions, job and event handlers, ContentCatalogue entry point
    outbound/             repositories, ContentAI, SourceRepository, MediaStore, publisher
```

The file-by-file layout across the monorepo is in [CONTENT-MODULE-STRUCTURE.md](CONTENT-MODULE-STRUCTURE.md).

The **catalogue contract** (effective importance, rubric format, published shapes) is the one piece other contexts compile against. It is defined once and versioned ([ARCHITECTURE.md › Design Conventions](ARCHITECTURE.md#design-conventions): one source per contract).

---

## 4. Domain layer

### 4.1 Aggregates

Every versioned aggregate follows one generic shape from Review & Versioning:

```
VersionedItem<T>
  id, kind
  versions: Version<T>[]        append-only; state Draft → InReview → Approved → Superseded | Rejected
  draft: Version<T>?            at most one at a time, based on a specific approved version
  liveVersion: Version<T>?      the latest approved one
  holds: Hold[]                 reasons the item is kept out of the catalogue
  retired: Retirement?
```

| Aggregate | Identity | Holds | Invariants |
|---|---|---|---|
| **Series** | `SeriesId` | Name as parents know it (e.g. Platinum, Kollig, Via Afrika), optional logo, notes | Unique name; a textbook belongs to exactly one series; no publisher is recorded |
| **SourceDocument** | `SourceDocumentId` | Type (**textbook** or **standard document**), title, **series** (textbooks), edition/ISBN (informational; a textbook spans editions), grade, subject, **language**, cover, **openness (open / closed)** | Language fixed once content exists; every fact anchored in it shares its language |
| **Standard** | `StandardId` | Name (e.g. CAPS), level names, **mapping depth**, openness | No versions; a material revision is a separate standard |
| **StandardNode** | `StandardNodeId`, stable, language-independent | Standard, level, parent; title, description and content items **per language**; optional metadata (teaching time, assessment weighting) | Created by confirming standard node candidates; content items extracted where the document lists them. **Several documents, one tree (R22):** the first document imported creates the structure; later documents (another language or phase) only add their text to matched nodes or **propose** new nodes for a curator to confirm, never move or delete nodes; re-importing the same file revision changes nothing; a new curriculum edition is a separate standard, and textbook mappings to the old one stay until a curator remaps them |
| **Exhibit** | `ExhibitId` | Source page version + region, **type** (diagram, table, chart/graph, map, photo, illustration, timeline, other), caption, linked fact IDs, open alternatives (uploaded files, versioned and reviewed) | Learner-visible only if its source is open or it has an approved open alternative |
| **BrandContentLicence** | (brand, source) | Brand, source document or standard | Catalogue and enrolment lists show only licensed sources per brand |
| **IndexTree** | One per source document | Nodes term > topic > subtopic with page ranges; CAPS mapping per node; proposal, confirmation and correction history; a **revision number** that increases with each confirmation or correction (R9) | Page ranges of sibling nodes don't overlap, except that neighbours may share **one boundary page**, split by the heading's position (above → previous node, below → next; R22); confirmed by a person before placement runs; each correction re-runs placement. **Node identity (R22):** rename or move keeps the ID; a split retires the old ID with *replaced by* the new IDs; a merge points both old IDs to the merged node; a deleted ID resolves to nothing. Scope resolution follows these records, so a stored selection covers the replacements; a deleted part is reported as *not available yet* (R2) |
| **Upload** | `UploadId` | Drive file ID (Google Drive **is** the storage for original PDFs; Slaag keeps no copy) + the PDF's **SHA-256 checksum**, tags (grade, source document, optional section and page ranges), uploader | Idempotent on (file ID, checksum). **Drive's revision history is never used** (R25): a PDF in Drive is never overwritten or deleted once registered; a correction is a new file. If a registered file's checksum no longer matches when it is read again, the upload is flagged for a curator |
| **Page** | (source document, edition label, printed page number) | Its page versions; the current one; uploads without an edition label belong to the main edition | At most one current page version. The **latest attempt** and the **current version** are separate: a newer version becomes current (superseding the old one) only once it has passed the quality check and been extracted; a version flagged for re-photographing never supersedes (R8) |
| **PageVersion** | `PageVersionId` | Rendered image, transcription with layout blocks (headings, margin boxes, captions, diagram regions), quality result, index placement, **pipeline state**, AI provenance | Advances only forward through the pipeline states (or to Failed / FlaggedForRephoto / Superseded); results for a superseded version are ignored |
| **FactCandidate** | `FactCandidateId` (never a `FactId`) | Proposed statement, paraphrases, anchor (source, region, verbatim, position type, signal, importance), links, `ReconciliationProposal` | Resolved exactly once: new fact, accepted match, combined, or rejected |
| **Fact** = `VersionedItem<FactCore>` + lineage | `FactId`, stable across versions and re-anchoring | Core: canonical statement, 1–2 paraphrases, fact type, key terms. Lineage: `mergedFrom[]`, `splitFrom`, `mergedInto`, `splitInto[]` | Created only by approving a candidate, a merge or a split; merge and split create new IDs and retire the old ones; a fact with no live anchor is in no scope |
| **SourceAnchor** = `VersionedItem<AnchorContent>` | `AnchorId`, stable across page versions | `FactId`; source document, page version(s), section, region (may span **two consecutive pages**), verbatim text, index node, CAPS reference (from node unless overridden), position type, importance signal, **tier + weight** | Belongs to exactly one fact at a time; re-anchoring, placement, importance or region edits create new versions; placement versions are auto-approved |
| **FactLinkSet** = `VersionedItem<Link[]>` | One per `FactId` | Outgoing links: *elaborates*, *part of* (with position), *related* | Links point to other facts by ID; no links to itself; no "duplicates" type; a link is live only while both facts are live |
| **Question** = `VersionedItem<QuestionContent>` | `QuestionId` | Type, difficulty, fact IDs, **anchor IDs** (all in one source document; stable IDs, used for liveness), **pinned input versions** (the exact fact-core, anchor and exhibit versions each question version was written from; used for history and traceability, design review R5), basis (paraphrase / anchor verbatim), prompt and options, model answer (citing facts), rubric (catalogue format), diagram crop | Can't be approved without model answer and rubric, versioned together; live only while its own version, its facts' cores and its anchors are live; ≥3 open problem reports → hold |
| **GenerationRun** | `GenerationRunId` | Curator, fact selection, mode (generate more / regenerate), options, urgency, per-source counts, provenance, cost, **replacement set** (regenerate mode: the anchors to regenerate and the drafts produced for them; outcome "no replacement" if all are rejected) | Started only by a curator; only approved facts with live anchors are generated from; **no regenerate run may start on anchors with an open regenerate run** (R7) |
| **ReviewBatch** | (generation run, source document) | Mechanical questions of that run and source; sample; sample verdicts | 10% sample **rounded up, at least 5** (a batch of 5 or fewer is reviewed in full), ≥95% pass → every question in the batch approved whole (question, model answer, rubric); otherwise the whole batch goes to full review; a failed sample item is rejected or edited and never goes live; none live before the batch passes (AC-C18, R13) |
| **AiRoutingTable** | one per environment | For each AI task kind: the route (provider, model, prompt version), optional shadow route and sample rate | Set freely by a system administrator (no evaluation gate, R14); changes apply to new submissions only (in-flight tasks finish on the route that started them) |
| **ProblemReport** | `ProblemReportId` | Question + version, reporter (brand, account, child, role), client report ID, reason, status | Open reports from ≥3 **different accounts** on one question version place a hold; one open report per account per version; a retried report (same client ID) is ignored; approving a corrected version closes the old version's open reports as fixed; resolving the review releases the hold (R17) |

### 4.2 Value objects

| Value object | Meaning |
|---|---|
| `SourceRef` | Source document + page version(s) + section |
| `PageRegion` | Area of a page image; may continue onto the next page |
| `LayoutBlock` | A transcribed block with kind (heading, margin keyword box, body, summary box, caption, example/enrichment box, activity, diagram) and region |
| `PositionType` | Where on the page an anchor sits (margin keyword/definition box, body, heading, summary/"remember" box, caption, example/enrichment, activity) |
| `FactType` | Definition, fact, list item, process step, cause and effect, date or event, diagram/table label |
| `ImportanceSignal` | The textbook signal behind a proposed importance (margin keyword, bold term, heading, summary box, end-of-chapter question, body text, enrichment) |
| `Importance` | Tier (Core / Supporting / Peripheral) + weight |
| `EffectiveImportance` | `{ anchorId, tier, weight }` chosen for a fact in a scope |
| `AnchorPreference` | Optional filter on position types (e.g. margin keywords only) |
| `IndexNodeRef`, `StandardNodeRef` | Place in the source's own index tree; reference to a node in a standard (e.g. CAPS) |
| `Scope` | Index nodes or page ranges within one source document |
| `FactSelection` | Ready for questions · approved since · by structure · hand-picked; across any source documents |
| `ReconciliationProposal` | New fact · re-anchor existing anchor `AnchorId` · additional anchor on `FactId` · (optionally) a core change |
| `EditImpact` | Minor (questions stay live, queued for Gate 2) or material (questions held until Gate 2) |
| `HoldReason` | Problem reports · material edit awaiting Gate 2 |
| `QuestionType`, `Difficulty`, `Basis` | Question kind; easy / medium / hard; paraphrase or anchor verbatim |
| `ModelAnswer`, `Rubric` | Answer citing source facts; rubric in **format version 1** of the catalogue contract: key points with weights and required flags, correct/partial thresholds, misconceptions, never-correct answers, and mechanical variants ([ARCHITECTURE.md › rubric format](ARCHITECTURE.md#content-rubric-format-catalogue-contract-format-version-1)) |
| `Provenance` | Provider, model, prompt version, route (champion or shadow), cost, time, attempt |
| `AiRoute` | Provider, model, prompt version |
| `QualityResult` | Readable, or flagged with reasons (blur, skew, glare, cut-off) |

### 4.3 Domain policies and rules

| Policy / rule | Decides | Used by |
|---|---|---|
| `PageQualityPolicy` | Whether a read page is usable or flagged for re-photographing | Ingestion |
| `PlacementPolicy` | Page → index node from page ranges; anchor → node, splitting a page at mid-page headings; an anchor spanning pages goes by its start; unclear → curator queue | Sources |
| `ImportanceProposalPolicy` | Signal → proposed tier and weight (AC-C26) | Ingestion (candidates) |
| `effectiveImportance(fact, scope, anchorPreference?)` | Strongest anchor in scope, or strongest of the preferred type; none → fact drops out | **Catalogue contract**: question generation and Prep |
| `GenerationDefaultsPolicy` | Questions per fact by effective tier (~4 / 2 / 0–1) and types by fact type (AC-C13) | Question bank |
| `MechanicalRubric` | Derives rubrics for mechanical types from the question (correct option, sequence, blank, ordering partial credit) | Question bank |
| `LineageRules` | Merge: new fact takes all anchors and links (re-pointed; links among merged facts dropped). Split: anchors and links assigned by the curator | Fact model |
| `LivenessRules` | Fact, anchor, link and question liveness (see [ARCHITECTURE.md › the live catalogue](ARCHITECTURE.md#content-the-live-catalogue)) | Catalogue projection |
| Review policies | **Reviewer mode** per textbook or subject: **AI review** (year-1 default: independent AI check of every item, confident → live, doubtful → curator queue, curator spot checks at a set rate) or **curator review** (Gate 1 full; light review for anchors and link sets; Gate 2 full for judgement types, sampled `ReviewBatch` for mechanical types); placement auto-approved | Review & Versioning |
| `ReconciliationOrder` | Shortlist (the existing facts a new candidate is compared with): the superseded page version's anchors first, then facts in the same language and subject mapped to the **same CAPS subtopic**, trimmed by key-term text search when large. **For a page not yet placed:** facts anchored in the same textbook within 5 pages either side, plus facts in the same grade and subject sharing a key term, **at most 50**. **Candidates still waiting in Gate 1** are always included (R12) | Ingestion |
| `RetryPolicy` | Which failures retry automatically (free steps; transient AI failures) and which wait for a curator; when a source pauses | Ingestion |

### 4.4 Question types for early access (design review R23)

The one authoritative list. *Code* = marked entirely by code, reviewed at Gate 2 by the 10% sample (AC-C18); *AI grader* = written, marked per rubric key point, every question reviewed by a curator.

| Type | Rubric variant | Marked by | Gate 2 |
|---|---|---|---|
| Multiple choice | `choice` | Code | 10% sample |
| True / false | `trueFalse` | Code | 10% sample |
| True / false with correction | `trueFalse` + `correction` key points | Code for true/false, AI grader for the correction | Every question |
| Fill in the blank / fill in the keyword | `blank` (spelling tolerant; undecided → *close*, AC-E12) | Code | 10% sample |
| Put steps in order | `ordering` (partial credit for the longest run in order) | Code | 10% sample |
| Match term to definition | `matching` (partial credit per correct pair) | Code | 10% sample |
| Name the missing step | key points | AI grader | Every question |
| Define the term | key points | AI grader | Every question |
| Short "why" (cause and effect) | key points | AI grader | Every question |
| Multi-fact paragraph question | key points | AI grader | Every question |
| Label the diagram | — | **Deferred** (D3) | — |

**Rubric facts:** every key point's `factIds` must be among the question's own facts; checked in `RecordGeneratedQuestions` and on every edit.

### 4.5 Domain events

| Event | Payload (in short) | Consumed by |
|---|---|---|
| `UploadRegistered` | upload, source document | Ingestion (render pages) |
| `PageVersionRead` / `PageFlaggedForRephoto` | page version, quality | Ingestion; coverage |
| `PageVersionSuperseded` | old and new page version | Ingestion (re-anchoring) |
| `IndexTreeConfirmed` / `IndexTreeCorrected` | source document, tree revision | Sources (`PlacePages`) |
| `CandidatesExtracted` | page version, candidate IDs | Ingestion (reconciliation) |
| `FactCandidateResolved` | candidate, outcome, resulting fact/anchor | Coverage |
| `VersionApproved` | item kind, item ID, version, edit impact | Catalogue projection; Question bank (minor/material handling) |
| `ItemHeld` / `ItemReleased` / `ItemRetired` | item kind, item ID, reason | Catalogue projection |
| `FactsMerged` | from[], into | **Prep** (`Mastery`: lower estimate); Question bank (re-point questions) |
| `FactSplit` | from, into[] | **Prep** (`Mastery`: inherit); Question bank (re-point questions) |
| `GenerationRunCompleted` | run, per-source counts | Review & Versioning (open `ReviewBatch`es) |
| `ReviewBatchPassed` / `ReviewBatchFailed` | batch | Review & Versioning |
| `ProblemReportThresholdReached` | question | Announcement only (run log, notifications). The hold itself is placed inside `ReportProblem`, in the same transaction as the third report |
| `StandardTreeConfirmed` | standard, source document, language | Sources (mapping proposals for textbook index trees) |
| `ExhibitAlternativeApproved` | exhibit, alternative version | Catalogue projection (exhibit becomes learner-visible) |
| `BrandContentLicenceChanged` | brand, source, granted / revoked | Catalogue projection; Account (textbook lists for enrolment) |
| `AiReviewCompleted` | item, verdict (confident / doubtful), reasons | Announcement only (run log). Auto-approval or queueing happens inside `RecordAiReview`, in the same transaction as the verdict |

Where a reaction must happen together with the change (the hold on the third report, auto-approval after a confident AI review), the use case does it in the same transaction and the event is only an announcement; events trigger handlers only for reactions that may follow later.

Events leave through the transactional outbox ([ARCHITECTURE.md › Data & Consistency Decisions](ARCHITECTURE.md#data--consistency-decisions)); every handler is idempotent.

---

## 5. Lifecycles

**PageVersion pipeline**
```
Registered → Rendered → Reading → Read ─┬→ Extracting → Extracted → Reconciled → InReview → Resolved
                                        └→ FlaggedForRephoto
any step → Failed (automatic retry only for free steps and transient AI failures; otherwise manual)
newer version of the same page → Superseded
repeated failures in one source → that source's pipeline Paused until a curator resumes it
```
**Placement is not a pipeline step** (R9). Each page version has a separate **placement status**: *not placed*, *placed against index-tree revision n*, or *needs a curator*. It doesn't block extraction or review.

**Version (any versioned item)**
```
Draft → InReview → Approved (live) → Superseded
                 ↘ Rejected
```

**Item availability**
```
Live ⇄ Held(reason…)      Live | Held → Retired
```

**FactCandidate**
```
Proposed → (Gate 1) → ApprovedAsNewFact | MatchAccepted | Combined | Rejected
```

---

## 6. Application layer: use cases

One use case per operation. Each loads aggregates, calls domain behaviour, saves, and publishes events; no business rules live here. "Actor" is who or what starts it.

### 6.1 Source setup
| Use case | Actor | Does |
|---|---|---|
| `RegisterSeries` / `EditSeries` | Curator | Creates or renames a series (unique name) |
| `RegisterSourceDocument` | Curator | Creates a textbook record in a series (AC-C1) |
| `UploadTableOfContents` | Curator | Registers the ToC PDF; submits an `IndexProposal` task |
| `RecordIndexProposal` | Job (AI result) | Stores the proposed tree and CAPS mapping |
| `ConfirmIndexTree` | Curator | Confirms or corrects the tree; emits `IndexTreeConfirmed` |
| `CorrectIndexTree` | Curator | Changes nodes or ranges later, recording rename, move, split (*replaced by*), merge and delete for each node ID (R22); emits `IndexTreeCorrected` |

### 6.2 Intake
| Use case | Actor | Does |
|---|---|---|
| `RegisterUpload` | Curator | Records the Drive file ID, the PDF's checksum and tags; idempotent on (file ID, checksum) (R25) |
| `RenderPages` | Job | Turns the uploaded PDF into one image per photographed page in media storage (a two-page spread becomes a left and a right image). Each image is a page version identified only by **upload, position and spread side**; it has **no page number yet** and supersedes nothing (R8) |
| `ClaimPage` | Job (after reading) | Attaches a page version to its page (source document, edition label, printed number) once reading has found the number; an unreadable or missing number, or the same page twice in one PDF, goes to the page-number work queue. Concurrent claims of one page are ordered by a database constraint (R8) |
| `AssignPageNumber` | Curator | Resolves a page version whose printed number couldn't be read, or a duplicate; then `ClaimPage` |

### 6.3 Reading and quality
| Use case | Actor | Does |
|---|---|---|
| `SubmitPageReading` | Job | Submits a `PageReading` task (urgency from the upload) |
| `RecordPageReading` | Job (AI result) | Stores transcription and layout; applies `PageQualityPolicy`; creates diagram crops |
| `CollectAiResults` | Scheduled job | Collects finished AI tasks and hands each to its `Record…` use case |
| `RetryFailedStep` | Job (free steps; transient AI failures) / curator | Automatic only for steps with no AI cost and for transient, usually uncharged AI failures; otherwise manual, per page or in bulk, showing the estimated cost before confirming |
| `PauseSourcePipeline` | Policy (repeated failures) | Pauses a source document's pipeline after the failure threshold and alerts the curator |
| `ResumeSourcePipeline` | Curator | Resumes a paused source after investigation |

### 6.4 Placement
| Use case | Actor | Does |
|---|---|---|
| `PlacePages` | Event (`IndexTreeConfirmed` / `Corrected`) **and** after `ClaimPage` when the tree is already confirmed | Places page versions and their anchors against the **current tree revision**; auto-approved anchor versions; unclear cases to the "unplaced" queue. A result calculated against an older tree revision is discarded. A curator's manual placement is **locked**: automatic placement never overrides it, and a tree correction that conflicts with it sends the page back to the curator's queue (R9) |
| `PlaceAnchorManually` | Curator | Resolves an unplaced page or anchor; the placement is locked |

### 6.5 Extraction and reconciliation
| Use case | Actor | Does |
|---|---|---|
| `SubmitExtraction` | Job | Submits `CandidateExtraction` with the previous and next page (their current versions) as context; a fact spanning two pages belongs to the page where it starts (R12) |
| `RecordExtraction` | Job (AI result) | Creates `FactCandidate`s with anchors, signals, importance and links |
| `ProposeMatches` | Job | Builds each candidate's shortlist (`ReconciliationOrder`: old page anchors, then same CAPS subtopic, trimmed by key-term text search) and submits **one** cheap-model `MatchJudgement` per page |
| `RecordMatchJudgement` | Job (AI result) | Stores the `ReconciliationProposal` on the candidate; candidate enters Gate 1 |
| `ReextractPages` | Curator | Re-runs extraction (e.g. new prompt) through the same reconciliation path |
| `RecheckAfterPlacement` | Job (page placed, or a standard mapping changed) | Re-checks the facts first created from that page against the CAPS-subtopic shortlist; likely duplicates go to the curator as **merge suggestions**, never merged automatically (R12) |

### 6.6 Gate 1: resolving candidates
| Use case | Actor | Does |
|---|---|---|
| `ApproveCandidateAsNewFact` | Curator | Creates `Fact`, its first `SourceAnchor` and `FactLinkSet` (approved) |
| `AcceptCandidateMatch` | Curator | Re-anchors an existing anchor or adds an anchor to an existing fact (light review; the fact must be in the textbook's language, R22); a proposed core change becomes a fact-core draft for full Gate 1 |
| `CombineCandidates` | Curator | Joins candidates into one before approval (no lineage); same language only (R22) |
| `EditCandidate` | Curator | Edits statement, paraphrases, anchor details, importance or links before deciding |
| `RejectCandidate` | Curator | Rejects; no `FactId` is created |
| `RegenerateWithFeedback` (candidate or fact) | Curator | **Herskep met terugvoer:** the curator selects what to redo (statement, paraphrase 1 or 2), writes feedback, and the AI produces a new draft version of the **same** candidate or fact (same ID), which goes back through review. Works on one item or a batch with one note. The feedback is stored with the version |
| `ResolveOrphanedAnchor` | Curator | For an old anchor with no match after page replacement: retire it or re-anchor elsewhere; a fact left with no anchor is retired |

### 6.7 Fact maintenance (approved facts)
| Use case | Actor | Does |
|---|---|---|
| `EditFactCore` | Curator | Opens (or joins) the one draft of the fact core |
| `ApproveFactCore` | Curator | Approves with `EditImpact` minor or material |
| `MergeFacts` | Curator | New fact from several (all in the same language, R22); takes all anchors and links; lineage; `EditImpact` (default **material**); **in the same transaction** creates a new version of each affected question pointing to the new fact (minor: approved automatically, so it never stops being live; material: a Gate 2 draft, question held); emits `FactsMerged` (R6) |
| `SplitFact` | Curator | New facts from one; curator assigns anchors and links; lineage; `EditImpact` (default **material**); **in the same transaction** each question follows the anchors it was written from, and its rubric key points follow the same mapping; a question whose anchors land on several new facts, or with a key point that can't be mapped, is material whatever the curator chose; emits `FactSplit` (R6) |
| `RetireFact` | Curator | Retires a fact and its anchors |

### 6.8 Anchors and links
| Use case | Actor | Does |
|---|---|---|
| `EditAnchor` | Curator | Importance, region, CAPS override (light review) |
| `ApproveAnchor` | Curator | Light review approval |
| `EditFactLinks` | Curator | Opens the link-set draft; a change that would create a loop of *elaborates* or *part of* links is refused with a message (R23) |
| `ApproveFactLinks` | Curator | Light review approval with `EditImpact` (e.g. a *part of* change is material for ordering questions). After a merge or split, *part of* positions are renumbered: a merged step takes the earliest position it replaces; split steps take consecutive positions where the original was and later steps move down; the curator confirms the order here (R23) |

### 6.9 Question generation
| Use case | Actor | Does |
|---|---|---|
| `PreviewGeneration` | Curator | Resolves the `FactSelection` and shows defaults per fact (effective importance, fact type); counts are **estimates** (the run shows actual counts); a selection over **200 facts** is shown split into several runs (R21) |
| `StartGenerationRun` | Curator | Fixes selection, mode, overrides and urgency, and **pins a manifest**: the exact fact-core and anchor versions and each source's openness at the start (R11); submits `QuestionGeneration` tasks per fact or fact group per anchor source |
| `RecordGeneratedQuestions` | Job (AI result) | Validates schema; **compares with the manifest**: a draft whose fact or anchor is no longer live or has a newer version, or a verbatim draft whose source is now closed, is discarded and logged (R11); derives mechanical rubrics; creates question drafts and submits each draft's **`ModelAnswerCheck`**, then its **`DuplicateQuestionCheck`** (against the fact's existing questions, rejected included), each its own AI task. Only a draft that passes both goes to AI review or Gate 2 |
| `CompleteGenerationRun` | Job | When every draft has been through its checks: records counts and cost; ends the run as **completed**, **completed with failures** (failed facts listed for manual retry) or **cancelled**; emits `GenerationRunCompleted` |

### 6.10 Gate 2
| Use case | Actor | Does |
|---|---|---|
| `OpenReviewBatches` | Event (`GenerationRunCompleted`) | One batch per source document for mechanical questions; draws the sample (10% rounded up, at least 5; batches of 5 or fewer in full) |
| `ReviewSampledQuestion` | Curator | Pass / fail (with edits) for a sampled question |
| `CloseReviewBatch` | Job | ≥95% → approve all; otherwise send all to the full queue |
| `RegenerateQuestionWithFeedback` | Curator | **Herskep met terugvoer** for questions: select question, model answer and/or rubric, write feedback; the AI produces a new draft version of the same question (one item, or a batch such as all "why" questions on one topic in a run), which goes back through review. Feedback stored with the version |
| `ReviewQuestion` | Curator | Full review: approve, edit (question, model answer, rubric together), set difficulty, reject |
| `RetireReplacedQuestions` | Called **inside every approve or reject** of a draft from a regenerate run, same transaction | Retires an old question only when it was written from the run's selected anchors, **every one of its facts** has at least one **live** replacement from the run written from the same textbook's anchors, and all the run's drafts for those anchors are decided; if every replacement is rejected, old questions stay live and the run is logged "no replacement" (R7) |
| `RetireQuestion` | Curator | Retires a question |

### 6.11 Holds and problem reports
| Use case | Actor | Does |
|---|---|---|
| `ReportProblem` | **Prep** (parent or child) | Records a report on a question version from a reporter (brand, account, child) it was served to (R15); holds it when open reports come from 3 different accounts (AC-C21, R17) |
| `ResolveProblemReports` | Curator | Reviews the question; releases the hold or edits/retires |
| `HoldItem` / `ReleaseItem` | Policy / curator | Generic hold handling |

### 6.12a Standards
| Use case | Actor | Does |
|---|---|---|
| `RegisterStandard` | Curator | Creates a standard (e.g. CAPS) with level names, mapping depth and openness; a revision that matters is registered as a separate standard |
| `UploadStandardDocument` | Curator | Registers a standard document (e.g. one phase × subject × language) as a source; runs through intake and reading |
| `RecordStandardExtraction` | Job (AI result) | Creates **standard node candidates** (tree and node content, down to content items where listed); for a later language, proposes matches to existing nodes |
| `ConfirmStandardTree` | Curator | Confirms or corrects nodes and matches against the document; adds that language's text; emits `StandardTreeConfirmed` |
| `MapIndexNodesToStandard` | Curator (AI-proposed) | Maps a textbook's index nodes to standard nodes at the mapping depth; anchors inherit the references unless overridden |

### 6.12b Exhibits and openness
| Use case | Actor | Does |
|---|---|---|
| `SetSourceOpenness` | Curator | Marks a source open or closed |
| `RecordExhibits` | Job (reading result) | Stores crops as exhibits with a type, linked to the facts they illustrate after extraction |
| `EditExhibit` | Curator | Changes type, caption or linked facts |
| `UploadExhibitAlternative` | Curator | Uploads an open alternative for an exhibit (versioned; reviewed); emits `ExhibitAlternativeApproved` on approval |

### 6.12c Brand content licensing
| Use case | Actor | Does |
|---|---|---|
| `GrantBrandContentLicence` / `RevokeBrandContentLicence` | System administrator | Adds or removes a source (textbook or standard) for a brand; overlap allowed; emits `BrandContentLicenceChanged` |

### 6.12d AI review (reviewer mode)
| Use case | Actor | Does |
|---|---|---|
| `SetReviewerMode` | Curator | AI review (year-1 default) or curator review, per textbook or subject |
| `SubmitAiReview` | Job | Submits an independent AI check for each new or changed item (fact candidate, anchor, link set, question) |
| `RecordAiReview` | Job (AI result) | Applies only to the **exact draft version** it reviewed: if a curator edited the draft meanwhile, the verdict is discarded and the edited draft goes to the curator or a fresh AI review (R11). Confident → approves (auto-approval logged as AI); doubtful → curator queue with reasons |
| `DrawSpotCheckSample` | Scheduled job | Samples auto-approved items at the configured rate (**20% for written questions**) into the curator's spot-check queue (AC-C34) |
| `SetAiRoute` | System administrator | Points a task kind at a route (provider, model, prompt version), freely; suitability is judged by people (R14) |
| `SetShadowRoute` | System administrator | A challenger route and sample rate (default 0%) for a task kind; a sample of real tasks is also sent to the challenger |
| `RecordShadowResult` | Job (AI result) | Stores the challenger's output beside the champion's for comparison; never applied to content |
| `RecordSpotCheck` | Curator | Pass / fail (with edits); updates the error rate per textbook and item kind, counted over the **last 50 spot checks**. Above **5% with at least 20 checks**, it places an **auto-approval pause** on that textbook and item kind (AC-C34, R13) |
| `ResumeAutoApproval` / `PauseAutoApproval` | Curator | Resumes or manually places a pause. **A pause beats the reviewer mode:** while paused, AI verdicts that would approve (including those already on their way) send the item to the curator's queue. Items already live stay live; those auto-approved since the rate was last healthy are listed for re-check, newest first (R13) |

### 6.12 Query services (back office reads)
Read models, not use cases; they don't load aggregates or call the domain. Each calls its read port (section 7).

| Query | Shows |
|---|---|
| `PipelineStatus` | Page versions per state per upload and source document; failures with reasons; paused sources; AI cost so far |
| `ReviewQueue(kind)` | Candidates (Gate 1), anchors and link sets (light), questions (Gate 2 full), sampled questions, problem reports |
| `PageNumberQueue`, `UnplacedQueue`, `RephotoQueue` | Curator work queues |
| `Coverage(sourceDocument)` | Filterable by series. Pages uploaded / flagged / extracted, facts approved, questions generated / live, **facts with no live question anchored in this source**, Core facts with fewer than 2 and Supporting facts with fewer than 1, nodes not covered (including empty nodes), unplaced pages (AC-C6) |
| `RoutePerformance` | Per task kind and route: spot-check error rate, curator edit and reject rates, problem reports, AI-reviewer doubt rate, cost per page or per question; side-by-side samples from a second route (R14) |
| `SpotCheckErrorRate` | Error rate of auto-approved items per textbook and item kind, from spot checks |
| `BrandContent(brand)` | Sources licensed to a brand |
| `ExhibitsNeedingAlternatives` | Exhibits from closed sources linked to live facts, without an open alternative |
| `GenerationRunLog` | Runs with selection, mode, options, counts, cost (AC-C17) |
| `ItemHistory(item)` | Versions, transitions, who and when (AC-C20, C22) |
| `Traceability(question)` | Question version → its **pinned** anchor and fact-core versions → page version → upload → source document (AC-C22); shows what the question was actually written from, even after re-anchoring |

### 6.13 Catalogue projection
| Handler | Trigger | Does |
|---|---|---|
| `UpdateLiveCatalogue` | **Called inside the same transaction** by every use case that changes liveness: approvals, holds, releases, retirements, merges and splits, **brand licence changes, source openness changes, exhibit changes** | Recalculates liveness of the item and its dependants, so the change is visible (or gone) the moment it commits; no outbox lag (design review R4) |
| `RebuildLiveCatalogue` | Operator | Rebuilds the projection from the system of record **one textbook at a time**, each in its own short transaction that locks that textbook, so concurrent changes to it wait; no switch-over step (R21) |

---

## 7. Ports (owned by the application layer)

| Port | Operations (in short) | Boundary ([ARCHITECTURE.md › Boundary map](ARCHITECTURE.md#boundary-map)) |
|---|---|---|
| `ContentAI` | `submit(task, urgency) → TaskRef`; `collect() → [(TaskRef, Done(result) \| Failed(reason))]`; tasks: `IndexProposal`, `PageReading`, `CandidateExtraction`, `MatchJudgement`, `QuestionGeneration`, `ModelAnswerCheck`, `DuplicateQuestionCheck`, `StandardExtraction`, `StandardNodeMatch`, `AiReview`, `Regeneration`. Provider-neutral: the adapter routes each task kind to its configured provider | Full + anti-corruption |
| *AI task durability (R10)* | Every AI task is first **recorded in Slaag's database** as an `AiTask`: Slaag's own task ID, kind, target item, **input revision**, route (provider, model, prompt version), attempt; states *prepared → submitted (provider ticket) → result received → applied / discarded as stale / failed*. Submission sends Slaag's task ID to the provider (e.g. the batch custom ID); a **recovery job** finds tasks sent but without a saved ticket by asking the provider for that ID, instead of sending again. The raw result is saved first, then applied in its own transaction that marks the task applied (never applied twice). Before applying, the target's current revision is compared with the task's input revision; if it changed, the result is discarded (cost still recorded). No result after the provider's window (24 h for batches) → checked with the provider by ID; unknown there → failed, for manual retry |
| `SourceRepository` | `fetch(fileId) → file content`; the caller checks the checksum (Drive revisions are not used, R25) | Full |
| `MediaStore` | `putPrivate(content) → ref`; `signedStaffUrl(ref, actor)` (short-lived, after a role check); `publish(ref)` / `unpublish(ref)` (copy to or delete from the public area and purge the CDN); `publicUrl(ref)` (R16) | Partial |
| Read ports (query services) | One per query service, returning flat, screen-shaped rows; no aggregates or domain: `PipelineStatusReads`, `ReviewQueueReads`, `WorkQueueReads`, `CoverageReads`, `SpotCheckReads`, `RunLogReads`, `ItemHistoryReads`, `TraceabilityReads`, `BrandContentReads`, `ExhibitReads`, `CatalogueReads` (resolveScope, sessionBundle, lineage) | Full |
| Repositories | One per aggregate: `SourceDocuments`, `IndexTrees`, `Uploads`, `Pages`, `FactCandidates`, `Facts`, `SourceAnchors`, `FactLinkSets`, `Questions`, `GenerationRuns`, `ReviewBatches`, `ProblemReports`; each with optimistic version checks | Full |
| `UnitOfWork` | `run(work)`: gives `work` repositories and an `EventPublisher` bound to one database transaction; commits when it returns, rolls back if it throws (Unit of Work pattern) | Shared |
| `JobQueue` | `enqueue(job, key)`, `schedule(job, when)`; idempotency key per job | Shared job service |
| `EventPublisher` | `publish(event)` inside the same transaction (outbox) | Shared |
| `Clock` | `now()` | Partial |

Provider identifiers, prompts and payload formats live only inside the adapters (Design Conventions).

---

## 8. Inbound adapters

Each one translates input, **authenticates** (resolves the request context: actor and role), calls **one** use case or query service with that actor, and presents the result. No rules here, **permission rules included**: each use case authorises its actor itself (see [Roles](#0-roles)), so the rule holds whichever adapter calls it. Framework-bound adapters (TanStack Start server functions) live in `apps/backoffice`; framework-free ones (job and event handlers) live in `content/adapters/inbound/` ([CONTENT-MODULE-STRUCTURE.md](CONTENT-MODULE-STRUCTURE.md)).

| Inbound adapter | Driven by | Calls |
|---|---|---|
| **Back-office server functions** (staff only; authenticate and pass the actor; the use case authorises, and every back-office **query** checks the staff role too, R15) | Curators, system administrators | Sections 6.1–6.11 commands and 6.12 queries |
| **AI result collector** | Scheduled job (runs as the **system** actor, like every job, R15) | `CollectAiResults` → `Record…` use cases |
| **Pipeline job handlers** | Job queue | `RenderPages`, `SubmitPageReading`, `SubmitExtraction`, `ProposeMatches`, `CompleteGenerationRun`, `CloseReviewBatch`, retries |
| **Domain event handlers** | Outbox events | `PlacePages`, `OpenReviewBatches` (`RetireReplacedQuestions` runs inside approve and reject, R7; questions are re-pointed inside `MergeFacts` and `SplitFact`, R6; the catalogue is updated inside each use case's transaction, not by a handler) |
| **`ContentCatalogue` entry point** (in-process) | **Prep** | `resolveScope`, `sessionBundle`, `lineage` (queries on the live catalogue); `reportProblem` (use case) |

## 9. Outbound adapters

| Port | Adapter role | Current choice ([TECH-STACK.md](../TECH-STACK.md)) |
|---|---|---|
| `ContentAI` | **Routing adapter** over one adapter per provider (same task schemas, own prompts and translation); batch where the provider offers it, real time otherwise | Anthropic initially: Claude Sonnet 5.5 (page reading), Claude Opus 5.5 (extraction, generation), Claude Haiku 5.5 (matching, duplicate checks); other providers added for evaluation and routed per task kind |
| `SourceRepository` | Source document repository | Google Drive (Shared Drive), service account |
| `MediaStore` | Object storage: a private bucket (never on the CDN) and a public bucket behind the CDN | Cloudflare R2 + CDN |
| Repositories, projection | System of record | PostgreSQL |
| `UnitOfWork` | Database transaction | Drizzle transaction over PostgreSQL |
| `JobQueue` | Queue and scheduler | pg-boss, separate worker process |
| `EventPublisher` | Transactional outbox | PostgreSQL outbox |

### 9.1 The published interface (for Prep)

Defined in [ARCHITECTURE.md › Content: the live catalogue](ARCHITECTURE.md#content-the-live-catalogue):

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

supportedTextbooks(brand, grade?, subject?, series?)
  → { grade, subject, series, textbookId, supported }[]      (for Account and the checkout gate)
```

**Supported textbook (AC-C38; design review R1):** a textbook is supported for a brand when it is licensed to that brand and **every node of its current term is covered**. *Current term:* a term becomes current **2 weeks before it starts** (AC-C23). *Expected nodes:* every node of the confirmed index tree in that term; a node with **no approved facts is not covered** unless a curator marks it **no testable content**. *Counting questions:* live, not held, licensed to the brand, and **written from that textbook's anchors** (≥ 2 per Core fact, ≥ 1 per Supporting fact). Support is recalculated in the live catalogue whenever liveness changes, so checkout reads it cheaply. A textbook that becomes unsupported at a term rollover is closed to new sign-ups only. Tests: an empty node, a hold that drops a Core fact to one question, a term rollover.

**Scope resolution (AC-C39; design review R2):** `unavailable` carries a reason (*textbook not supported*, *not licensed to this brand*, *nothing in scope available yet*). Every missing part, whatever the internal cause (not uploaded, unplaced, unpublished, below the coverage threshold), is reported to families as **not available yet**; internal causes never leak (AC-E7b). The scope picker and the planner both use `resolveScope`, so they can't disagree.

**Caller context and learner-safe responses (design review R15):** every catalogue call takes the **brand**, which Prep takes from the signed-in session, never from what the app sends; a source or question not licensed to that brand is treated as not found. `reportProblem` carries the reporter (brand, account, child) and the session the question was served in; Content accepts a report only for a question version actually served to that child. `sessionBundle` is for the server only: Prep sends the app **before answering** the prompt, options and diagram only; **after answering** the verdict, feedback and model answer; the **rubric never leaves the server**. Families see only past questions their own child answered, in their own brand, from what Prep stored at the time (still readable if a licence is later withdrawn). Curators and system administrators are platform staff and see all brands. Tests: the same source ID under a brand without a licence returns nothing; a report for a question not served to that child is refused; no answer or rubric field reaches the app before the child answers.

**Private and public media (design review R16):** uploads, page photos and crops from closed sources live in the **private** area and are never on the CDN; staff see them through links valid for about 10 minutes, issued after a role check. An exhibit is copied to the **public** area (CDN, content-hashed names) only when it is **open and approved**. When it is hidden, retired or its source becomes closed, the catalogue stops returning its link in the same transaction (R4), and after commit the file is deleted from the public area and purged from the CDN. Open-exhibit links are not per brand; the catalogue decides which brand gets the link (R15). The app stores only open exhibits. Tests: a closed crop never gets a public URL; an unpublished exhibit is gone from the public area; an expired staff link is refused.

**Scope-relative importance (design review R3):** the catalogue keeps one row per live anchor (no per-fact snapshot); `resolveScope` picks the strongest anchor **in scope** at call time. Ties: higher tier, then higher weight, then lowest anchor ID. Overlapping selections are combined, each fact once. An anchor spanning two pages belongs to every page it spans. `sessionBundle` serves a question only if **all** its facts are in the assessment's scope. Tests: the same fact in two textbooks, the same fact on two page ranges of one book, a two-page anchor at the edge of a range.
plus the events `FactsMerged` and `FactSplit`. Never verbatim text, page images, drafts or review state.

---

## 10. End-to-end flows

**Upload to Gate 1**
1. Curator: `RegisterUpload` → `RenderPages` (spreads split; page versions created).
2. Jobs: `SubmitPageReading` → … → `RecordPageReading` (quality; crops) → `PlacePages` if the tree is confirmed.
3. Jobs: `SubmitExtraction` → `RecordExtraction` (candidates) → `ProposeMatches` → `RecordMatchJudgement`.
4. Candidates appear in the Gate 1 queue with their proposals.

**Re-photographed page**
1. New upload with an existing page number → new page version; old one `Superseded`.
2. Extraction and reconciliation look first at the old version's anchors.
3. Curator accepts matches (anchors move, `AnchorId` and `FactId` kept, light review); changed statements go to full Gate 1 with minor/material; unmatched old anchors are resolved.
4. Mastery is untouched; questions stay live unless an edit is material.

**Curation over weeks, then one generation run**
1. Ten PDFs ingested; curators approve facts over two weeks.
2. Curator: `PreviewGeneration` with selection "ready for questions" across the ten source documents → `StartGenerationRun` (batch).
3. Results recorded per source; `OpenReviewBatches` per source; judgement types to the full queue.
4. Each passing batch and each approved question goes live at once.

**Merge**
1. Curator: `MergeFacts(a, b)` → fact `c` with all anchors and links; `a`, `b` retired.
2. `FactsMerged` → Prep sets `c`'s mastery to the lower of `a` and `b` in every active assessment.
3. In the same transaction as step 1, each question gets a new version pointing to `c`: approved automatically if the merge is minor (never stops being live), otherwise a Gate 2 draft with the question held.

**Approval to live**
1. The approving use case calls `UpdateLiveCatalogue` in the same transaction, which recalculates the item and its dependants; `VersionApproved` is published as an announcement.
2. Prep's next session plan re-resolves scope and picks it up.

---

## 11. Open points

### Resolved (2026-11-23)
| # | Point | Decision |
|---|---|---|
| O1 | Do questions stay live while re-reviewed after a merge or split? | A merge or split is treated as a **material** edit by default: its questions are held until Gate 2. The curator can mark it **minor** to keep them live |
| O2 | When regenerated questions retire the old ones | For each fact, when it has at least one approved replacement from the run **and** all the run's drafts for that fact are resolved. *Superseded by R7 (2026-12-10).* |
| O6 | Who may retire facts and questions, and resolve orphaned anchors | **Content curators** retire facts and resolve orphaned anchors; **content curators** may retire questions |
| O7 | Index tree corrections after facts are live | Placement re-runs; anchors move nodes (auto-approved); index-node scopes in Prep re-resolve at the next session plan |
| O3 | `SimilarityIndex` technology | **Dropped.** Reconciliation: shortlist (old page anchors; same CAPS subtopic, trimmed by key-term text search) + one cheap-model `MatchJudgement` per page. Duplicate questions: one cheap-model `DuplicateQuestionCheck` per fact per run. No vector index |
| O5 | Rubric format | **Format version 1** in the catalogue contract: the evaluator judges each key point, code decides the Verdict; partial credit by weights, required points and thresholds; fill-in-the-blank uncertain band → Close. Grader: Haiku 5.5 primary, Sonnet 5.5 escalation |
| O4 | Retries of failed pipeline steps | Free steps retry automatically (3 attempts, 1 min → 10 min → 1 h); AI steps retry automatically only for transient, usually uncharged failures (switchable); charged bad output waits for a manual retry; a source pauses after 5 failures in a row; manual retries show the estimated cost. **R24:** a monthly Content AI budget (all Content AI work) stops new sends at 100% (alert and side-by-side samples stop at 80%); at most 20 tasks at the provider at once; on any pause, unsent tasks wait and sent tasks finish and are applied |

| O8 | Page identity across editions | Optional curator-only **edition label** per upload; page identity (textbook, edition label, page number); facts from every edition merge as extra anchors; parents' page-range scopes resolve against the main edition |
| O9 | Review with almost no reviewer capacity in year 1 | **AI review** by default: independent AI check of every item (different prompt, ideally a different model); confident → live, doubtful → curator queue; curator spot checks at a set rate; problem reports as the safety net; **curator review** switchable per textbook or subject. Applies to Gate 2 judgement types too |
| O10 | Verbatim question basis | Allowed only for anchors in **open** sources |
| O11 | Standards and language | One language-independent node with text per language; a later language's document is matched to existing nodes |
| O12 | Where Standards live | A module inside the Content context |
| O14 | Exhibit types | Diagram, table, chart/graph, map, photo, illustration, timeline, other |
| O15 | Measuring AI quality in the pipeline | ~~Content AI evaluation set with a gate~~ **Dropped 2026-12-10 (R14):** human judgement from production signals per route |
| O16 | Regenerating with feedback | Kept as a curator tool (**herskep met terugvoer**) for candidates, facts and questions: a new draft version of the same item, back through review; the feedback is stored |
| O17 | Publisher vs series | **Series** is an entity (Platinum, Kollig, Via Afrika…); every textbook belongs to one; the publisher is not modelled. Back-office lists (sources, pipeline, review queues, spot checks, exhibits, coverage, runs) filter by series |

### Resolved (2026-12-10, Content design review)
Decisions on the external Content logical design review (2026-12-10; the review file was deleted once every point was recorded), numbered as its points.

| # | Point | Decision |
|---|---|---|
| R1 | Supported textbooks can't be derived from the coverage report | Published read `supportedTextbooks(brand, grade, subject, series)` kept in the live catalogue; exact rules in §9.1 (empty nodes not covered unless marked no testable content; only live, unheld, licensed questions from the textbook's own anchors count; a term is current from 2 weeks before it starts). Checkout shows a concise summary of supported series per subject and grade, without blocking sign-up (AC-L1a) |
| R2 | The scope contract can't explain what's missing | `resolveScope` returns a `ScopeResolution`: status (covered, partial, unavailable with a reason), facts, covered and missing parts; families only ever see "not available yet"; picker and planner share it (§9.1) |
| R3 | A per-fact snapshot can't hold scope-relative importance | No `FactRef` snapshot; one catalogue row per live anchor, indexed by textbook + page and + node; effective importance computed per call with deterministic ties; two-page anchors on both pages; questions served only when all their facts are in scope (§9.1) |
| R4 | Holds and revocations reach Prep late through the outbox | The catalogue is updated **in the same transaction** as every liveness change, including licence, openness and exhibit changes (§6.13). A session in progress keeps questions already sent and its answers are marked; the next bundle excludes what is no longer live. Exhibit images are served by 1-hour signed links. Large changes stay one transaction; rebuild remains a repair tool |
| R5 | Live and historical content need different references | Each question version pins the exact fact-core, anchor and exhibit versions it was written from, alongside stable IDs for liveness. Anchor moves with unchanged wording keep approval; changed wording is **material** for a verbatim-based question (held, Gate 2) and minor by default for a paraphrase-based one. Traceability follows pinned versions. Test: an old response reconstructs what was served after re-anchoring |
| R6 | A minor merge can't keep questions live as designed | Questions are re-pointed **inside** `MergeFacts`/`SplitFact` as new question versions (minor: approval carried over; material: Gate 2, held). Splits map questions and rubric key points by their anchors; unmappable cases are material. Prep maps late answers forward through `lineage` (following chains), applies each lineage event once by event ID, and treats a missing estimate as unpractised when taking the lower. Tests: minor merge stays live, split across two facts, late answer after merge then split, replayed `FactsMerged` |
| R7 | Regeneration retirement too broad; can miss completion | Each run records its replacement set; every approve **or reject** of a run's draft re-checks retirement in the same transaction; an old question is retired only when written from the run's anchors, every fact has a **live** replacement from the same textbook's anchors, and the run's drafts for them are decided; all rejected → old stay, run "no replacement"; no overlapping regenerate runs. Tests: approve then last reject, all rejected, multi-fact, held replacement, overlapping run |
| R8 | A page gets its number before Slaag knows it | Splitting the PDF creates page versions identified by upload, position and spread side only; `ClaimPage` attaches them to a page once the number is read (or entered by a curator); unclear numbers and duplicates go to the work queue; concurrent claims ordered by a constraint. A new version becomes current only after passing quality and extraction; a blurry one never supersedes. Tests: blurry replacement, unreadable number, two uploads of page 60, duplicate page in one PDF |
| R9 | Placement doesn't fit the forward-only pipeline | Placement removed from the pipeline sequence; separate placement status per page version keyed to an index-tree revision; runs after `ClaimPage` and on every tree confirmation or correction; stale results discarded; manual placements locked. Tests: page uploaded after confirmation, old job after a newer correction, correction conflicting with a manual placement |
| R10 | AI tasks can be lost or applied twice after a crash | `AiTask` recorded before sending, with Slaag's own ID, target, input revision, route and attempt; the ID travels with the task so a recovery job can find a lost ticket at the provider; result saved, then applied once in its own transaction; stale results discarded by input revision; unknown outcomes checked with the provider after its window, then failed for manual retry (§7). Tests: crash after sending, crash after collecting, result for a re-photographed page, the same result collected twice |
| R11 | Generation and review don't re-check their inputs | Runs pin a manifest (versions, openness); drafts are discarded when their inputs changed; AI review applies only to the exact draft version; preview counts are estimates; run end states completed / completed with failures / cancelled; per draft: generated → model-answer check → duplicate check → AI review or Gate 2. Tests: fact retired mid-run, source closed during a verbatim run, curator edit before AI review, partial provider failure |
| R12 | Matching when a page isn't placed yet | Unplaced pages get a capped shortlist (same book ±5 pages, plus same grade and subject sharing a key term, max 50); waiting Gate 1 candidates always included; `RecheckAfterPlacement` suggests merges once placed; extraction context is the previous and next page, and a spanning fact belongs to its starting page. Tests: unplaced page whose fact exists, the same fact in two editions uploaded together, a fact spanning pages 60–61 |
| R13 | AI review rules drifted across documents | Content design aligned with AC-C18 and AC-C34 (sample rounded up, min 5, whole-question approval, 20% written spot checks); error rate over the last 50 checks, pause from 20 checks; a pause beats the reviewer mode, including verdicts in flight; live items stay live and are listed for re-check; failed sample items never go live. Architecture corrected: under AI review the AI check also confirms matches |
| R14 | Routing promotion evidence is underspecified | **Evaluation dropped by the owner:** no evaluation set, gold labels, eval runs or gate; a system administrator switches routes freely; suitability judged by people from production signals per route (`RoutePerformance`), with optional side-by-side samples |
| R15 | Interfaces lack the inputs to enforce their own permissions | Every catalogue call takes the brand (from the signed-in session); `reportProblem` carries the reporter and serving session and is accepted only for a question served to that child; back-office queries check the staff role; jobs run as the system actor; families see only their own child's past questions in their brand, staff see all brands; the app gets no model answer before answering and never the rubric (§9.1) |
| R16 | Media path needs a private/public boundary | Two storage areas: private (uploads, page photos, closed crops; short-lived staff links after a role check; never on the CDN) and public (open, approved exhibits only, behind the CDN); unpublishing deletes the file and purges the CDN; the app stores only open exhibits (§9.1, §7) |
| R17 | Concurrency rules need database enforcement | Five Content rows added to ARCHITECTURE.md › Paths that must not race (#19–23): one open draft per item, a candidate resolved once, one current page version, retirement serialised on the generation run, the report hold serialised on the question; 3 reports means 3 different accounts; race tests run on real PostgreSQL |
| R18 | Module map and package rules describe different boundaries | Eight modules (Standards listed; AI work split out of Ingestion); modules organise files and are not enforced walls; CI enforces the layer rule and Content's outer boundary; one owner per type (`PageVersion` in Sources, exhibits in Fact model, review batches and problem reports in Question bank) (§2) |
| R19 | The published boundary and composition root need distinct entry points | Three entry points (`@slaag/core/content`, `/server`, `/worker`) enforced by package exports, a lint rule and a compile test; owners for the catalogue contract, back-office shapes and AI provider formats; the easy-split claim removed; owner's rule: good modularisation, but performance comes first (CONTENT-MODULE-STRUCTURE.md › Rules) |
| R20 | Shared Unit of Work can leak ownership and commit partial failures | Context-scoped Unit of Work (Content's repositories, outbox, job queue only); only Ok commits; jobs and events in the same transaction; no outside calls inside a transaction (R2 upload before, AI, CDN and email after commit as jobs); failure-injection tests on real PostgreSQL (CONTENT-MODULE-STRUCTURE.md › shared) |
| R21 | Dependency indexes and bounded reads | Link tables question version → fact / anchor (pinned versions) / exhibit, indexed both ways; live anchors store first and last page; index nodes store their tree path; aggregates load live version + open draft only, history read by history queries; catalogue rebuilt one textbook per transaction; limits: shortlist 50, generation run 200 facts, fan-out batches of 500 |
| R22 | Index corrections and standards imports need stable references | Neighbouring index nodes may share one boundary page, split by heading position; node IDs survive rename and move, splits and merges are recorded and followed by scope resolution, deletes resolve to *not available yet*; the first standard document creates the tree, later ones add text or propose nodes, re-imports are no-ops, a new edition is a separate standard; one language per fact, enforced on merge, match, combine and anchoring |
| R23 | Supported mechanics and link contracts | One question-type table (§4.4): what is generated, how it is marked and how it is reviewed; match term to definition joins the sample-reviewed types (PRD AC-C18); loops of *elaborates* or *part of* links are refused; *part of* positions renumbered after merge and split; rubric key-point facts must be the question's own facts |
| R24 | Worker budgets and Content signals | Retries only for usually-free failures, never for charged bad output; monthly Content AI budget set by a system administrator (80% alert and samples stop, 100% no new sends); ≤ 20 tasks at the provider, ≤ 5 database connections; on pause, unsent tasks wait and sent ones finish; signals: provider wait vs own backlog, stuck runs, review backlog, cost per approved item, spend vs budget; load test runs ingestion during the learner peak (RELIABILITY.md) |
| R25 | Source and derived artifacts need a recovery and retention plan | Google Drive is the only store of original PDFs; Drive revisions are never relied on (no overwrite or delete once registered; corrections are new files; file ID + SHA-256 checksum recorded, mismatch flagged); generated images stay in R2 with no extra backup (regenerable from Drive); retention: images in use kept, unreferenced images deleted after 60 days, raw AI outputs 12 months then summary; backup window 35 days; restore drill checks an old upload, its question and images, and a catalogue rebuild (RELIABILITY.md › retention) |
| R26 | The safety net proves the happy path only | Safety Net #6 runs through the real database, queue and catalogue with a faked AI provider; new #12 Content hard cases (one test each for R1, R4/R15, R6, R7, R10/R11, R17, R21); CI gate 5 covers every no-race row; the architecture plan is marked as dated history (TESTING.md) |
| Structure | Planned code structure and dependency boundaries | Shared kernel named (IDs, `Actor`, `Result`, money, dates) as the domain's only outside import; rubric format and effective importance defined in the domain and re-exported by `public/`; AI task schemas moved to the application layer beside `ContentAI`; each app wires only what it uses; the file tree is a target map; the **vertical slice** (approve a candidate → Prep finds the fact) is the first build step, covering the review's "decisions to settle first" with R1, R2, R4, R5, R7, R15, R17 (CONTENT-MODULE-STRUCTURE.md › First build step) |

### Still open
| # | Open point | Suggested direction |
|---|---|---|
| O13 | Withdrawing a textbook (legal request) | Parked until needed |
| O18 | Series-specific ingestion prompts (different layouts per series, e.g. where keywords appear) | Future consideration, not decided: revisit once ingestion quality is tested across several series (ARCHITECTURE.md Debt Ledger D10) |
