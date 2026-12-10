# Testing

Logical design only: technology-neutral. Test tools and frameworks are chosen in [../TECH-STACK.md](../TECH-STACK.md). Architecture: [ARCHITECTURE.md](ARCHITECTURE.md). Reliability testing (load, soak, GameDay): [RELIABILITY.md](RELIABILITY.md).

## Test Strategy
Most tests sit in the inner rings, where they are fast and need no I/O. Few end-to-end tests. Fakes are kept honest by running the same contract suite against them and against the real adapter.

| Level | Covers | Runs against | Share |
|---|---|---|---|
| **Domain unit tests** | `PrepPlan` and every `PrepStrategy`, `Importance`, `Mastery` (incl. fact-link rules, lineage carry-over (split inherits, merge takes the lower) and Close = neutral), `effectiveImportance` (strongest anchor in scope; anchor preference), `FactCandidate` resolution and re-anchoring, `Marking` Verdict rules from key-point judgements (rubric format v1: required points, weights, thresholds, misconceptions) and the mechanical question types (incl. fill-in-the-blank tolerance → Close), `Assessment` invariants. **`Subscription` state machine as a table:** every provider-neutral fact × every state, including duplicates and out-of-order delivery | In memory | Most |
| **Use-case tests** | Each use case with fake ports and a fixed `Clock` | In memory | Many |
| **Adapter contract tests** | One suite per port (`AnswerEvaluator`, `ContentAI`, `PaymentGateway`, provider-event translator, `PushSender`, `EmailSender`, `IdentityProvider`, `MediaStore`, `EventPublisher`, `FeatureFlags`), run against **both** the fake and the real adapter (provider sandbox) | Fake + sandbox | Per port |
| **Between-context contract tests** | Each context's published interface; domain event schemas; rubric format versions; mobile API versions **N and N-1** | In memory | Per contract |
| **Concurrency tests** | The 15 no-race invariants ([ARCHITECTURE.md › Data & Consistency Decisions](ARCHITECTURE.md#data--consistency-decisions)), each with parallel requests | The real system of record | 14 |
| **End-to-end tests** | The tracer bullet, then the critical journeys (Safety Net Map) | Full stack, both channels | Few |
| **Static checks** | No hard-coded user-facing text (AC-X1); no hard-coded brand (AC-B1); **dependency rule** (inner rings never import outer rings; no context touches another's data) | Source | Every change |
| **Grader evaluation** | Verdict agreement with moderator marking **≥ 90%** (AC-E9) on a moderator-marked evaluation set of children's Afrikaans answers; rerun on any change to grader, prompt, rubric format or `AnswerEvaluator` provider | Evaluation set | On grader changes |
| **Device & data budget** | 2 GB Android device runs sessions and animations smoothly; ≤ 5 MB per 15-min session (AC-G7, G8); web journeys on the browsers in AC-G7a | Real devices | Before pilot, then per release |

**Grader spike (prototype, thrown away):** 3–5 days, before `Marking` is built for real. Run Haiku 5.5 with Sonnet 5.5 escalation against ~200 Afrikaans written answers marked by moderators per key point, and measure Verdict and key-point agreement and the escalation rate. The prototype code is discarded; the **evaluation set is kept** as the grader evaluation above.

## Content AI evaluation
Adopted 2026-11-24. A fixed, growing set of inputs with gold outputs for every AI task in the Content pipeline, so a prompt, model or pipeline change is shown to help before it touches real content. With AI review as the year-1 default reviewer, this and the curator's spot checks are the main measures of content quality.

**Parts:** *eval cases* (input + gold output, labelled by the curator), *scorers* (exact where possible: text error rate, set matching; an AI judge with a rubric where judgement is needed, itself checked against curator labels), *eval runs* (prompt version, model, score per metric, cost; stored and comparable with production provenance).

| Task | Metrics | Starting target |
|---|---|---|
| Page reading | Verbatim text error rate; margin keyword boxes found; page number; quality flag | Text error ≤ 1% |
| Fact extraction | Recall; precision; one idea per fact; verbatim accuracy; fact type; importance tier; key terms | Margin keyword recall ≥ 98%; recall ≥ 95%; precision ≥ 90% |
| Paraphrases | Same meaning; key terms kept (AI judge) | — (set after first run) |
| Fact matching | Accuracy on same / different / same-but-changed pairs; false merges weighted above misses | False merges ≤ 1% |
| Index tree and standard mapping | Nodes, page ranges, mapping to the right standard node | — (set after first run) |
| Standard extraction | Nodes and levels against a gold tree | — (set after first run) |
| Question generation | Answerable from source facts only; one right answer for multiple choice; plausible distractors; Afrikaans quality; Grade 4–7 suitability; rubric covers the model answer | Answerable ≥ 99%; one right answer ≥ 98% |
| AI reviewer | Planted errors caught; bad items passed | Catches ≥ 90% of planted errors |

Targets are starting values, adjusted after the first run.

**Comparing providers.** An eval run is keyed by route (provider, model, prompt version), so the same gold set can be run against several routes for a task kind. The `ProviderComparison` report shows, per task kind, each route's scores, cost per page or per question, and time; the cheapest route meeting every target is the candidate for production. A route can be set live only with a passing eval run. For evidence on real pages, a **shadow route** sends a sample of production tasks (rate set per task kind, default 0%) to a challenger as well; its output is stored beside the champion's, compared with it and with the curator's later decisions, and never applied.

**The set:**
- **First gold set, ready before the first real textbook is ingested:** about **30 pages** across 3 subjects and several grades, chosen for variety (margin keyword boxes, tables, maps, lists, a blurry photo, a two-page spread), plus **3 tables of contents** and **one section of a CAPS document** (about 600 gold facts).
- **Labelling:** the curator corrects AI drafts; **5 pages are labelled from scratch** to measure how much correcting drafts biases the labels.
- **Planted errors:** about 200 deliberately wrong candidates and questions of known kinds (wrong word in verbatim text, wrong tier, invented fact, ambiguous question), to measure the AI reviewer.
- **Growth from real work:** any curator edit, rejection or spot-check result can be added to the set **with one click, by the curator's choice**, tagged with the error type.
- **Held out:** about a third of the pages are never looked at while tuning prompts. Production corrections added by curators go to the tuning part only; the held-out part grows only from new, untuned pages.
- Stored privately like other source material (closed textbook content).

**Use:**
- **Gate:** every change to a prompt, model or pipeline code for a task runs that task's evaluation; it is accepted only if **every metric meets its target and none drops beyond a tolerance**, judged on the held-out part; a change made to improve quality must also improve its target metric (CI gate 8; PRD AC-C36).
- **Production signals per prompt version:** spot-check error rate, curator edit and reject rates, problem reports per 1,000 answers, AI-reviewer doubt rate.
- **Where:** a separate developer tool (`evals/content/`), run from the command line or CI; each run costs a few dollars.

## Safety Net Map
| # | Flow | Test level | Status |
|---|---|---|---|
| 1 | **Tracer bullet:** child on a linked device adds a test → one suggested session (Afrikaans) → parent alerted by push and email | End-to-end, both channels | planned (first CI gate) |
| 2 | Parent signs up → subscribes (payment sandbox) → adds child → links a device | End-to-end | planned |
| 3 | Child starts a session → answers mechanical + written questions → Verdicts (incl. LLM-borderline and Close on timeout) → mastery and readiness update → parent alerted | End-to-end | planned |
| 4 | Failed collection found by the collection check → Overdue (one email) → still not collected (no email) → provider paused → Suspended → child blocked on every linked device → reactivation restores access | Use-case + state-machine table with recorded `fetch` responses (the sandbox cannot simulate failures); end-to-end payment sandbox for the reactivation checkout | planned |
| 5 | Parent revokes a device → its next access-token refresh is refused and the device returns to the link screen; requests carrying its current access token may still succeed until that token expires (**revocation delay of up to 30 minutes is expected, not a failure**); after expiry every request is rejected | End-to-end (with a controllable clock to cross the 30-minute expiry) + concurrency test (refresh vs revocation) | planned |
| 6 | Content: upload → facts → Gate 1 → generate questions with model answer + rubric → Gate 2 → published → appears in a session bundle | End-to-end (AI provider fake) + contract test | planned |
| 7 | Offer sign-up → discount locked in → reversion notice → amount change confirmed | Use-case + payment sandbox | planned |
| 8 | Account erasure → every context erases its data (incl. removal from ad-platform audiences) | Use-case + end-to-end | planned |
| 9 | Second (test) brand configured with no code change (AC-B8) | End-to-end | planned |
| 10 | Cancel (mandate ended at once) → Cancelling → resume before month end (no charge, billing from the 2nd) → Active; and cooling-off refund → Cancelled at once, access ends | Use-case + payment sandbox | planned |
| 11 | Out-of-order and repeated notifications; two checkouts completed in two tabs (second mandate ended, refunded, flagged); daily reconciliation catches a lost notification | State-machine table + use-case | planned |

## CI Gates
Run in this order; a failing gate stops the pipeline.

1. **Tracer bullet** end-to-end (Safety Net Map #1)
2. **Static checks:** no hard-coded text or brand; dependency rule
3. **Domain unit + use-case tests**
4. **Contract tests:** adapters (fakes), between contexts, mobile API N and N-1
5. **Concurrency tests** for the 15 invariants
6. **Migration compatibility:** every schema change works with the currently running version (expand-contract)
7. **Grader evaluation ≥ 90%:** only on changes to grading, prompts, rubric format or the grading provider adapter
8. **Content AI evaluation:** only on changes to a Content prompt, model or pipeline task code; every metric meets its target on the held-out part and none drops beyond tolerance; quality changes must also improve their target metric

Adapter contract tests against real provider sandboxes run on a schedule (nightly) and before each release, not on every change.
