# Reliability

Logical design only: technology-neutral. Dependencies are named by role; technology choices live in [../TECH-STACK.md](../TECH-STACK.md). Architecture: [ARCHITECTURE.md](ARCHITECTURE.md). Targets from Phase 3: **99.5% availability, RPO 15 min, RTO 4 h**.

All values below are **starting budgets** (2026-11-16), to be tuned from pilot measurements (January 2027).

## Integration-Point Audit
| Dependency (role) | Call style | Timeout (connect / response) | Circuit breaker | Bulkhead | Retry policy | Degradation | Status |
|---|---|---|---|---|---|---|---|
| **LLM grader** | Synchronous; the child waits | 1 s / **4 s total budget** | Opens at ≥50% failures or timeouts in 30 s (min. 20 calls); half-open after 30 s | **≤30 concurrent calls**; when full, Verdict = Close immediately | None (time budget) | Verdict **Close** at once; child continues; Close answers queued for moderator marking (AC-E12); Close is neutral for mastery | designed |
| **Payment provider**: user-facing (checkout, card update) | Synchronous | 2 s / 10 s | Opens after 5 failures in 60 s; half-open after 60 s | ≤10 concurrent | None (the parent retries) | Friendly "try again shortly"; no account change; children unaffected (Access held locally) | designed |
| **Payment provider**: background (cancel, amount change, status check) | Work queue | 2 s / 15 s | Shared with the row above | Own queue lane | Exponential backoff + jitter, ≤6 attempts over ~24 h, idempotency key; then flag staff | Delayed; reversion unconfirmed before the next billing date alerts staff (AC-A33) | designed |
| **Payment provider**: inbound webhooks | Received | — | — | — | Provider redelivers | Verify authenticity → save to inbox → acknowledge fast → process in the background. **Collection checks** (status per mandate after each billing date, daily while Overdue) detect failed collections and pauses, and catch lost notifications (PayFast is not relied on to notify failures) | designed |
| **Social identity provider** | Synchronous (sign-in) | 2 s / 5 s | Opens after 5 failures in 60 s | ≤10 concurrent | None | Email + password sign-in still works; children unaffected (they sign in with linked devices, not the identity provider) | designed |
| **Email provider** | Work queue only | 5 s / 10 s | Yes | **Two lanes:** billing + alert emails first; digest and other bulk mail after | Backoff + jitter up to 24 h, idempotency key | Emails delayed; nothing user-facing waits on them | designed |
| **Push provider** | Work queue only | 2 s / 5 s | Yes | Own lane | ≤3 attempts within 10 min; **dropped once stale** (30 min after the session time) | In-app reminders; parents still receive alert emails | designed |
| **AI content provider** | Back office, background batch | 5 s / 120 s per call | Yes | **Own workers, never shared with learner traffic**; ≤ 20 tasks at the provider at once; ≤ 5 database connections | Failures that usually cost nothing (network errors, timeouts, "too busy") ≤3 attempts; a charged but unusable answer is **never** retried automatically; then "retry needed" for the curator. **Monthly Content AI budget** set by a system administrator covers all Content AI work: alert and side-by-side samples stop at 80%, no new work sent at 100%; tasks already sent finish and are applied (Content design review R24) | Back office shows "processing delayed"; learners unaffected (published content untouched) | designed |
| **Object storage** | Reads via edge cache; uploads from back office | 2 s / 30 s (uploads) | Yes | — | ≤3 attempts on upload | Missing diagram shows a placeholder; label-the-diagram questions left out of that session's bundle | designed |
| **System of record** (internal) | Synchronous | Statement limit **2 s** for learner and parent requests; 60 s for batch and reports | — | **Separate connection limits** for learner traffic, back office, jobs and reports | Retry only transient conflicts, with backoff | Fail fast with a friendly error | designed |
| **Work queue** (internal) | — | — | — | Lanes per priority (above) | At least once; after the last attempt → **dead-letter + alert** | — | designed |

## Query & Resource Findings
**Pagination / bounded results**
- [ ] Every list endpoint is paginated: session log, assessments, review queues (~180k facts), problem reports, credit ledger, linked devices. (Owner: team, P1)
- [ ] School search returns ≤20 matches from ~2,000 schools. (Owner: team, P2)
- [ ] Partner sign-up exports are generated in the background as a file, never returned as one unbounded response. (Owner: team, P2)
- [ ] Session bundle capped at ≤40 questions, with image bytes inside the 5 MB per session budget (AC-G8). (Owner: team, P1)

**Steady state (automatic cleanup)**
| Item | Rule |
|---|---|
| Used or expired link codes | Purged after 24 h |
| Delivered outbox events | Purged after 7 days |
| Invalid push tokens | Removed when the push provider reports them invalid |
| Logs | Rotated; retention period to be set with the backup retention to-do |
| Suspended/cancelled family data | 30-day warning, then deletion at 12 months (AC-A16) |
| Database backups (point-in-time recovery) | **35 days** (Content design review R25) |
| Original textbook PDFs | Kept in Google Drive, the only store; never overwritten or deleted once registered (R25) |
| Page images, crops, exhibits referred to by any record | Kept |
| Images nothing refers to (unused crops, abandoned uploads) | Deleted once nothing has referred to them for **60 days**, which is longer than the 35-day backup window, so a restored database never points to a deleted image (R25) |
| Raw Content AI outputs | **12 months**, then reduced to the summary (task kind, route, model, prompt version, cost); accepted results live in fact and question versions (R25) |

**Self-inflicted load**
- [ ] Landing pages (marketing campaigns and partners) served from the edge cache (a partner newsletter can reach hundreds of thousands of members at once). (Owner: team, P1)
- [ ] Rate limits on checkout, sign-in (AC-A1a) and **link-code redemption** (guessing an 8-character code). (Owner: team, P1)
- [ ] **Usage limits module** with the first limit: 300 written answers per child per day sent to a model; past it, stop the child's sessions for the rest of the day; flag the child (staff only) and alert a system administrator on the first breach (AC-E25, ARCHITECTURE.md › Usage limits). Candidates for later limits on the same module: sign-in attempts, link-code redemption, sessions per day. (Owner: team, P1)
- [ ] The session-due push fan-out is spread over 1–2 minutes through the queue. (Owner: team, P1)

## Health Checks & Metrics
**Health checks**
- *Liveness:* the process is up.
- *Deep readiness:* the system of record and the work queue are reachable.
- Outside providers are **not** part of readiness (avoids flapping on provider blips); circuit-breaker states are reported separately.

**RED metrics and SLOs** (rate, errors, duration per published operation)
| SLI | SLO |
|---|---|
| Submit answer latency | p95 < 500 ms without the LLM; p99 < 5 s with it |
| Submit answer errors | < 0.5% |
| Alert delivery (child adds/edits a test; session completed) | 99% within 5 min (AC-O1, O4), per channel, from the server learning of the event to the push or email provider accepting it |
| Availability | 99.5% monthly |

**Symptom-based alerts**
- Error-budget burn rate too high
- Oldest queue message older than 5 min
- Oldest due notification in any lane overdue by more than 5 min (digest lane: not all sent by 20:00 on Sunday), or no heartbeat from a planning or sending loop (NOTIFICATIONS-CONTEXT.md N30)
- Webhook in the inbox unprocessed for more than 15 min
- Collection checks not completed by 12:00 on the day after a billing date
- A circuit breaker **stays** open for more than 10 min (opening alone is expected behaviour)
- Amount change (fee change; offer reversion after launch) unconfirmed before the next billing date
- Close rate or LLM cost per session spikes
- Anything in the dead-letter queue
- **Content (R24):** Content AI spend reaches 80% or 100% of the monthly budget; a generation run not finished after 24 hours; oldest task waiting at the AI provider (tracked separately from our own job backlog); review backlog size and oldest item; cost per approved question and per approved fact (dashboard)

**Correlation:** every request gets a correlation ID that is carried through events, jobs and outbound calls.

## Deploy vs Release
- **Zero-downtime deploys:** start the new version, pass the health check, switch traffic, keep the previous version ready.
- **Feature flags per brand and per family cohort** (pilot cohort first).
- **Kill switches:** LLM grading (forces Close), each prep strategy (falls back to Standard), offers, ad-platform event delivery and audience sync, each language.
- **Expand-contract schema changes:** every migration is backward-compatible with the running version, so rollback never needs a schema rollback.
- **Contract compatibility:** the server supports the current and previous mobile API versions; the Android app enforces a minimum version. Domain events are versioned; handlers accept the old and new shape during a transition.
- **Rollback:** redeploy the previous build within **10 minutes**. Content rollback = republish the previous (immutable) version.
- **Deploy windows:** no deploys 14:00–21:00 SAST; none in exam weeks without a reason.

### Capacity & failure testing before the pilot
- [ ] Load test to **3× the session-due burst (~600 req/s)**; document the first resource to saturate. A large textbook ingestion runs **during** the simulated learner peak; the test passes only if learner response times stay within target (Content design review R24). (Owner: team, due: before Jan 2027 pilot, P1)
- [ ] Notifications burst: 9,000 reminders over 90 s with alerts, sign-in emails and the digest at the same time; the 5-minute target holds (N30). (Owner: team, due: before the first pushes go to families, P1)
- [ ] 24-hour soak test at ~80% of the tested capacity, to catch leaks. (Owner: team, due: before pilot, P1)
- [ ] One **GameDay**, run by the team on a non-production environment with approved tooling: LLM grader down, payment webhooks delayed, restore from backup within RTO. (Owner: team, due: before pilot, P1)
- No failure injection in production in year 1.
