# PayFast Sandbox Spike

**Purpose:** answer open point **O-B1** in [BILLING-CONTEXT.md](../logical-design/BILLING-CONTEXT.md#11-open-points) before any billing code is written. The billing lifecycle is the riskiest integration on the pilot's critical path ([ARCHITECTURE.md › v1 Scope & Staging](../logical-design/ARCHITECTURE.md#v1-scope--staging)), and several acceptance criteria assume PayFast behaviour we have not seen yet.

**Timebox:** 3 working days, plus waiting time for PayFast support's written answers. **Output:** a findings table, recorded notifications for the translator's contract tests, and a go / adjust decision for the Billing design.

> Everything this plan says about PayFast is a **hypothesis to verify**, taken from PayFast's public developer documentation as we understand it. The spike exists because none of it has been confirmed in our own hands.

---

## 1. Questions and what depends on them

| # | Question | Depends on it | Hypothesis | Fallback if "no" |
|---|---|---|---|---|
| Q1 | Can we create a **monthly subscription through Onsite Payments** with a pro-rata **initial amount**, a **recurring amount** and a **billing date** on the 2nd? | AC-A3; `StartCheckout`, ProRata | Yes: `subscription_type=1`, `frequency=3`, `cycles=0`, `billing_date`, `recurring_amount`, `amount` | Redirect checkout instead of onsite (UX change only) |
| Q2 | Is an **initial amount of R0** allowed (first collection on the next 2nd)? | AC-A40 resume while Cancelling; O-B3 | Unclear | Charge a nominal pro-rata from the paid-through date, or accept a full month on resume |
| Q3 | What is the **minimum amount**? | ProRata edge cases; O-B4 | About R5 | The fold-into-next-period rule (already designed) |
| Q4 | What does the **ITN** for the first payment contain: `token`, `m_payment_id`, `pf_payment_id`, `payment_status`, amounts, `custom_*` fields, **masked card or expiry**? | Translator `MandateActivated`; AC-A21 card line | Token yes; card details probably not | Hide the card line on the account page |
| Q5 | Is there an ITN for **each recurring collection**, successful **and failed**? What does a failed one look like? | AC-A14/A15 (first vs final failure) | Success yes; failure unclear | Detect failures from the status query and the daily reconciliation; the first-failure email may then arrive up to a day late |
| Q6 | After PayFast's **final retry**, does the subscription become **paused** (or something else), and is that notified or only visible through the API? | AC-A15 (Suspended) | Unclear | Suspend from reconciliation (`fetch` status) instead of an ITN |
| Q7 | How many retries, over how many days? | Expectations in the overdue email; Overdue duration | Unclear | Ask support; word the email without a number |
| Q8 | Is there any **card-expiry** signal (ITN, API field, report)? | AC-A24/A25 | Probably not | Drop the expiry warning; keep "update card" always available; record in the PRD |
| Q9 | Does the **card-update** page (`/eng/recurring/update/{token}`) work for onsite subscriptions, and does an update produce an ITN or other confirmation? | AC-A4, A25 (notice clears on update) | Page yes; confirmation unclear | Clear the notice when the parent returns from the page, and rely on the next successful charge |
| Q10 | **Subscriptions API**: do `fetch`, `cancel`, `pause`, `unpause`, `update` (amount, run date) and `adhoc` work in the sandbox? What does each return and notify? | `PaymentGateway`; reconciliation; `EndMandate`; AmountChange (AC-A39); D9 | Yes, with `testing=true` | Without `update`: cancel and re-checkout for fee changes (very costly UX), so this is a **blocker to escalate** |
| Q11 | Does a **cancel by API** produce an ITN? What happens when the **buyer cancels** from PayFast's side (email link, portal)? | `MandateEndedByPaymentProvider`; no-race 4 | Unclear | Reconciliation catches it within a day |
| Q12 | **ITN mechanics:** signature with passphrase (field order, encoding), valid source hosts and IPs, the `/eng/query/validate` call, retries when we don't answer 200, ordering and duplicates | Translator `verify`; inbox; AC-A26 | As documented | None needed; this is implementation detail to pin down |
| Q13 | **Refunds:** is there an API, or only the merchant portal? Does a refund produce an ITN? | O-B5; AC-A38 | Portal; ITN unclear | Already designed: record refunds manually |
| Q14 | **Tokenisation / ad-hoc charges** (`subscription_type=2`) as an alternative mandate type | D9 (second products) | Available | D9 checks out the pro-rata part separately |

**Exit criteria.** Every question has an answer marked **confirmed in the sandbox**, **confirmed in writing by PayFast**, or **unknown**, with evidence (raw payload or email). For each "no" or "unknown", the fallback is accepted or a design change is written up in `BILLING-CONTEXT.md`.

---

## 2. What the sandbox can't show

The sandbox is unlikely to simulate **failed recurring collections, the retry schedule, pausing after the final retry, or card expiry** (Q5–Q8). These are exactly the behaviours AC-A14/A15 rest on. So the spike runs three tracks in parallel:

1. **Sandbox:** everything that can be tried (Q1–Q4, Q9–Q14).
2. **Written questions to PayFast support / integrations**, sent on day 1 (section 5), for Q2, Q3, Q5–Q8, Q11, Q13.
3. **Optional live test on the production merchant** (day 3): a R5 monthly subscription paid with a team member's **virtual card**, then the card frozen or its limit lowered before the billing date, to watch a real failure, the retries and the final status. It costs a few rand plus fees; it needs the live merchant account, and the subscription must be cancelled afterwards.

---

## 3. Setup (half a day)

| Item | Detail | Who |
|---|---|---|
| Sandbox account | A dedicated sandbox login (not the shared public test merchant) so the dashboard, passphrase and transaction history are ours | Product owner registers; shares the merchant ID, key and passphrase through the environment's secret store, never in chat or the repo |
| Public HTTPS endpoint for ITNs | PayFast must reach our `notify_url`. Options: **(a)** a tiny receiver deployed on the staging VPS (preferred: same network path as production); **(b)** a tunnel (e.g. Cloudflare Tunnel) to a developer's machine | Developer |
| Spike harness | **Written:** [spikes/payfast/](../../spikes/payfast/README.md) (not in `packages/`): signed form/onsite builder, ITN receiver that **stores every raw request** (headers, body, source IP) and verifies it, a small Subscriptions API client with header signatures, a script per experiment | Developer (Claude can write it) |
| Test page | One HTTPS page with PayFast's onsite script, to run Onsite Payments in a browser | Developer |
| Evidence folder | `spikes/payfast/evidence/` with one file per experiment: request sent, redirects, ITNs received, API responses, screenshots. Remove personal data before committing | Developer |

Running from this cloud session: Claude can write the harness and API scripts here, but this container can't receive ITNs, and outbound calls to `sandbox.payfast.co.za` and `api.payfast.co.za` would need those hosts allowed in the environment. Browser checkout and ITN capture need the staging VPS or a developer's machine.

---

## 4. Experiments

**Day 1: checkout and first payment**
| # | Experiment | Answers |
|---|---|---|
| E1 | Once-off onsite payment with signature + passphrase; capture the ITN; verify signature, source and the validation call; reply 500 once to see the retry timing | Q12 |
| E2 | Onsite **subscription**: initial = pro-rata, recurring = R149, `billing_date` = next 2nd, `custom_str1` = our checkout reference | Q1, Q4 |
| E3 | Same with initial R0; then R1, R2, R5 | Q2, Q3 |
| E4 | Abandon a checkout; complete two checkouts in two tabs for the same reference | No-race 18, checkout expiry |
| E5 | Send the support questions (section 5) | — |

**Day 2: managing a live subscription**
| # | Experiment | Answers |
|---|---|---|
| E6 | `fetch` on the E2 token: fields, status values, next run date | Q10 (reconciliation) |
| E7 | `update` the amount to R169 from the next run date; `fetch` again; watch for ITNs | Q10 (AmountChange) |
| E8 | Card-update page for the token; complete it; watch for ITNs and `fetch` changes | Q9 |
| E9 | `pause` / `unpause` (to learn what "paused" looks like in `fetch` and ITNs, even though Slaag won't pause) | Q6 (shape only) |
| E10 | `cancel` by API; then cancel another subscription from the buyer's side (email link or sandbox buyer view, if available) | Q11 |
| E11 | Trigger a recurring run if the sandbox allows it (run date today, or a sandbox "process now" option); record the ITN | Q5 (success) |
| E12 | `adhoc` charge on a tokenisation agreement (`subscription_type=2`) | Q14 |

**Day 3: gaps and write-up**
| # | Experiment | Answers |
|---|---|---|
| E13 | Refund in the sandbox portal; look for an API and an ITN | Q13 |
| E14 | Optional live failure test (section 2, track 3) | Q5–Q7 |
| E15 | Fill the findings table; turn the recorded ITNs and API responses into **fixtures** for the translator and `PaymentGateway` contract tests ([TESTING.md](../logical-design/TESTING.md), adapter contract tests); update `BILLING-CONTEXT.md` (O-B1–O-B5) and the PRD where a fallback changes a criterion | — |

---

## 5. Questions to send PayFast (day 1)

Ready-to-send draft: [spikes/payfast/support-email.md](../../spikes/payfast/support-email.md). Questions:
1. For a monthly subscription, how many times is a failed collection retried, over how many days, and is an **ITN sent for each failed attempt**? Please share an example payload.
2. After the final failed retry, what status does the subscription get (paused, cancelled, other), and **is an ITN sent**?
3. Is there any notification or API field for a **card about to expire**?
4. Can the ITN or the Subscriptions API return **masked card details** (last four digits, expiry)?
5. Can a subscription be created with an **initial amount of R0** and the first collection on `billing_date`? What is the **minimum amount**?
6. Is an ITN sent when the buyer **updates their card**, when a subscription is **cancelled by API**, and when the **buyer cancels** it themselves?
7. Is there a **refund API**, and does a refund produce an ITN?
8. Does `update` change the amount for the **next** collection if called a few days before the run date? Is there a cut-off?
9. With **one merchant account per brand**, are there any constraints on several merchant accounts owned by one company?

---

## 6. Deliverables

1. **Findings table** (section 1 with an "Answer + evidence" column), added to this file.
2. **Fixtures:** raw ITNs and API responses, anonymised, under `spikes/payfast/evidence/`, ready for contract tests.
3. **Design updates:** `BILLING-CONTEXT.md` open points closed or changed; provider facts (section 4.4) adjusted to what PayFast actually sends; `TECH-STACK.md` › Payments updated.
4. **Go / adjust decision** with the product owner. Blockers would be: no amount change by API (Q10), and no way at all to detect the final failure (Q5/Q6 with no ITN and no `fetch` status).

---

## 7. Findings

### 2026-12-01: from this cloud session (sandbox, no browser, no ITN receiver)
Run with `spikes/payfast/` against our own sandbox merchant. These are **creation-time** checks only: PayFast's `onsite/process` validated each request and returned a checkout identifier, but no payment was completed and no ITN was received.

| Q | Result | Evidence |
|---|---|---|
| Q12 (form signature) | **Confirmed:** our checkout signature (documented field order, PHP-style encoding, passphrase appended) is accepted; a wrong passphrase is rejected with *"signature: Generated signature does not match submitted signature"* | E1, E1-badsig |
| Q12 (API signature) | **Confirmed:** our Subscriptions API signature (headers + body + passphrase, sorted) is accepted; a wrong passphrase gives **HTTP 401** *"Merchant authorization failed."* | E6, E6-badsig |
| — (API errors) | **Note for the adapter:** `fetch` on an unknown token returns **HTTP 200** with `{"error":"Subscription not found"}`, so the adapter must read the body, not only the status code | E6 |
| Q1 | **Accepted at creation:** onsite monthly subscription with initial amount, `recurring_amount`, `billing_date`, `frequency=3`, `cycles=0`. Still to confirm: the payment itself and the ITN | E2 |
| Q2 | **Accepted at creation:** initial amount **R0.00** with the first collection on `billing_date`. Still to confirm in a browser that the card is captured with no charge and the mandate becomes active | E3 |
| Q3 | **Minimum R5.00** for a non-zero initial amount and for the recurring amount: R0.50–R4.99 rejected (*"outside the limits set by the merchant or PayFast"*), R5.00 accepted | E3 |
| — | A `billing_date` in the past is **accepted** at creation; Slaag must always compute the date itself | E3 |
| — (ITN port) | `notify_url` on ports 80, 443, 8080, 8081, 8000, 4443 and 8443, HTTP or HTTPS, is **accepted at creation**. Whether ITNs are actually **delivered** to a non-standard port is still to confirm with the first real payment (ports 80, 443, 8080 and 8081 are the safe choice) | ports |

### 2026-12-01: first browser test (receiver on the product owner's desktop, plain HTTP)
| Q | Result | Evidence |
|---|---|---|
| — (receiver reachability) | Public IP → router forward (8081) → Windows → WSL receiver works from a phone on mobile data | return test |
| Q1 (onsite modal) | With the test page and `notify_url` on **plain HTTP**, the onsite modal opens slowly, then shows *"Integration error: There was a problem loading the payment interface"*. Likely cause: onsite needs HTTPS. **To re-test on HTTPS** once the real site exists; the spike continues with the classic **redirect checkout** (`--redirect`), which sends the same ITNs | E2 |

### 2026-12-01: first payment round trip (redirect checkout, receiver on the desktop)
| Q | Result | Evidence |
|---|---|---|
| Q12 (ITN) | **Confirmed end to end:** ITN received; our signature check, source check (from 144.126.193.139, which resolves among PayFast's hosts) and `/eng/query/validate` (`VALID`) all pass. ITNs arrive within seconds. They come with a browser-like user agent and `referer: https://www.payfast.co.za` | E2 |
| Q4 (ITN contents) | Fields: `m_payment_id`, `pf_payment_id`, `payment_status`, `item_name`, amounts (`amount_gross`, `amount_fee`, `amount_net`), `custom_str1–5`, `custom_int1–5`, names, `email_address`, `merchant_id`, **`token`**, **`billing_date`**, `signature`. **No card details** (no last four digits, no expiry) | E2 |
| — (later charges) | Every later charge on the mandate repeats the **original checkout's** `m_payment_id` and `custom_str1`, with its **own** `pf_payment_id`. Link charges to the mandate by token or checkout reference; deduplicate by `pf_payment_id`. Nothing in the ITN tells a first payment from a recurring or ad-hoc one | E2, E12 |
| Q1 | **Confirmed** with the redirect checkout: pro-rata initial amount charged (R7.45), subscription active, first recurring collection on `billing_date` (2027-01-02) | E2, E6 |
| Q10 `fetch` | Returns `amount` (cents), `cycles`, `cycles_complete` (the initial payment counts as 1), `frequency`, `run_date`, `token`, `status` (**1 = ACTIVE, 2 = PAUSED**), `status_reason`, `status_text` | E6 |
| Q10 `update` | **Confirmed:** amount R149 → R169 by API, reflected at once in `fetch`. **No ITN** for the change: confirmation is by `fetch` only | E7 |
| Q10 `pause`/`unpause` | Both work. Pausing **moves `run_date` one cycle forward** (skips a collection); unpausing restores it. `status_reason` "via external API". **No ITN** for either | E9 |
| Q14 / D9 (`adhoc` on a subscription token) | Accepted, but **charges the subscription's recurring amount (R169)**, ignoring the amount sent (tested with R45 as text and R12.34 as a number). Each produced a `COMPLETE` ITN with a new `pf_payment_id`; `cycles_complete` and `run_date` unchanged. **Not usable** for once-off pro-rata charges on a subscription mandate | E12, E12b, E12c |
| — (fees, sandbox) | R2.30 on R7.45; R9.88 on R169.00 | E2, E12 |

| Q9 (card update) | The update link (`/eng/recurring/update/{token}`) redirects to a PayFast page showing **"Card ending in \*4242, expiry 3/27"**: PayFast holds the masked card and expiry but sends neither in ITNs. The sandbox can't complete the update (*"Credit & Cheque card is currently unavailable"*). Whether an update is notified: **ask PayFast / live test** | E8 |
| Q11 (cancel by API) | **Works:** `fetch` shows **status 4 = CANCELLED**, reason "Cancelled via API". A **`CANCELLED` ITN** arrives within seconds. It has **no amounts and no `billing_date`**, fields in a **different order** (`token` second), and **reuses the first payment's `pf_payment_id`**. `/eng/query/validate` answers **`INVALID`** for it, while signature and source checks pass | E10 |
| — (after cancel) | `unpause` is refused, but as **HTTP 200** with `{"code":400,"status":"failed"}` in the body. `update` on a cancelled subscription still answers **success** | E10 |
| Q2 (R0 initial) | **Confirmed:** a redirect checkout with initial amount R0.00 completes, sends a `COMPLETE` ITN with a token, and `fetch` shows ACTIVE, `cycles_complete` 0, first collection on `billing_date` (2027-01-02) | E3 |

**Translator rules from these results:**
- Deduplicate ITNs by **(`pf_payment_id`, `payment_status`)**, never `pf_payment_id` alone: a cancellation reuses the first payment's ID.
- Build the signature string from the fields **in the order received** (confirmed with two different orders).
- Trust a `COMPLETE` ITN on signature + source + `VALID`. For a `CANCELLED` ITN, `validate` answers `INVALID`: trust signature + source, then **confirm with `fetch`** (status 4) before ending the mandate.
- Every API answer: read `status`/`code` in the **body**; HTTP 200 can carry a failure.

**Not run, by decision (2026-12-02):** buyer-side cancellation, refunds, the tokenisation agreement, the live failure test, and the questions to PayFast support. The design works with what was confirmed (below).

**Effect on the design (proposed):**
- **ProRata (O-B4):** a first period worth less than R5 uses an **R0 initial amount** with the first collection on the next billing date. This is the fold-into-next-period rule that `BILLING-CONTEXT.md` already has, and R0 makes it possible.
- **Resume while Cancelling (O-B3):** R0 initial amount, first collection on the next billing date, so nothing is charged for the month already paid. Confirm once a browser test shows an R0 checkout activates the mandate.

---

## 8. Outcome (2026-12-02)

**Decision: go, with design adjustments.** Every behaviour the pilot's billing lifecycle depends on was either confirmed or has a design that doesn't need it. Adjustments, now in [BILLING-CONTEXT.md](../logical-design/BILLING-CONTEXT.md) (B9–B14), [PRD.md](../PRD.md) (2026-12-02 revision) and [ARCHITECTURE.md](../logical-design/ARCHITECTURE.md) (Decision Log):

| Topic | Decision |
|---|---|
| Failed collections, final retry | Detected by Slaag's **collection check** (`fetch` after each billing date, daily while Overdue), not by failure ITNs. Overdue email up to a day after the failed attempt. Verify on the first real failures in the pilot (O-B9) |
| Card on file, card-expiry warnings | **Dropped** (AC-A21 card line; AC-A24, A25 withdrawn): PayFast shares neither. "Update card" always offered |
| Translator | Verify signature (fields in received order), source, and `validate` (`COMPLETE` must be `VALID`; `CANCELLED` confirmed with `fetch`); deduplicate on (`pf_payment_id`, `payment_status`); read every API body; never pause from Slaag |
| Amount changes | By API, confirmed with `fetch` (no ITN) |
| Pro-rata under R5; resume while Cancelling | R0 initial amount, first collection on the next 2nd |
| Second product (D9) | Free until the next 2nd, then an amount change; one charge per month |
| Once-off purchases | Own checkout each time; **no tokenisation** |
| Onsite modal | Failed on a plain-HTTP page; **re-test on the HTTPS site** before relying on it (fallback: redirect checkout) |

**Fixtures** for contract tests: [spikes/payfast/evidence/fixtures/](../../spikes/payfast/evidence/fixtures/README.md).

**Clean-up**
- [x] Test subscriptions cancelled (E2 by the cancel test; E3 R0 on 2026-12-02)
- [ ] Regenerate the sandbox passphrase (it was shared in chat) and update `spikes/payfast/.env` on the desktop (product owner)
- [ ] Remove the router forward of port 8081 when no more tests are planned (product owner)
- [ ] Optional: remove the two Windows firewall rules "PayFast spike 8081" and the `.wslconfig` mirrored-networking setting (product owner)
- [ ] Remove the worktree `~/projects/Slaag-payfast-spike` when done (`git worktree remove`) (product owner)
