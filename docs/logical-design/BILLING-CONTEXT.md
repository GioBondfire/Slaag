# Billing Context

Logical design only: technology-neutral. Components are named by role; technology choices live in [../TECH-STACK.md](../TECH-STACK.md). Requirements: [../PRD.md](../PRD.md) (AC-A3–A5, A13–A17, A21–A41, AC-M4–M6). Decisions and rationale: [ARCHITECTURE.md](ARCHITECTURE.md) (Bounded Contexts, Paths that must not race, Decision Log).

This document is the **inventory** of the Billing context: from a parent starting checkout to a product being paid for and **access** being granted, through failures, suspension, cancellation, reactivation, refunds and fee changes. It covers the context's model, lifecycles, use cases, ports, inbound and outbound adapters, and the published interface. Points still open are listed in [Open points](#11-open-points).

---

## 0. Roles

| Role | May do |
|---|---|
| **Parent** (any User with the Parent role in the account) | Check out, see the Account & subscription page, update the card, cancel, resume, reactivate |
| **System administrator** | Everything staff can do: record refunds, resolve billing flags, schedule standard fee changes, (after launch) manage offers |
| **Payment provider** (system actor) | Sends payment notifications; answers status queries |
| **Scheduler** (system actor) | Runs Billing's jobs (expire checkouts, collection checks, complete cancellations, amount changes, notices) |

A separate **billing support** staff permission is a later option; in year 1 only system administrators act on billing in the back office.

## 1. Scope

| In scope | Out of scope (other contexts or later) |
|---|---|
| Products and their standard fees per brand; billing accounts, payment mandates and payment standing; subscriptions per product and their lifecycle; charges and refunds; checkout, card update, cancellation, resumption, reactivation; payment failure episodes; amount changes at the provider (fee changes; offers after launch); **Access per product**; lifecycle and billing-notice events; the payment-provider translation layer and reconciliation | Sending emails and in-app notices (Notifications, from Billing's events); attribution and ad-platform events (Marketing, from Billing's events); partners and landing links (Marketing); account, members and consent (Account); sign-in and email verification (Identity & Access); data erasure in other contexts. **Later:** offers and discounts (D8), selling a second product and consolidated multi-line charges (D9), Slaag tax invoices (O-B6) |

---

## 2. Model at a glance

Three ideas carry the design (decisions 2026-11-26):

1. **A subscription is per product and lives for ever.** An account holds, per brand, at most one `Subscription` per `Product`. Year 1 has one product per brand (**Prep**, the test and exam preparation offering), but nothing assumes there is only one. A subscription is never replaced: reactivation reuses it.
2. **Who pays, and how, is the billing account.** One `BillingAccount` per account per brand owns the **payment mandate**, the billing day and the **payment standing**. Every subscription of that account and brand is collected through it, so a parent with two products gets **one charge, one transaction fee, one card**. Consolidation stops at the brand, because each brand has its own merchant account at the payment provider.
3. **A payment mandate is one standing authority at the provider.** A `PaymentMandate` is one recurring-billing agreement at the payment provider, created by one successful checkout: the card, the billing day and the recurring amount. A billing account has **at most one live mandate** and keeps its past ones. Card updates and amount changes act on the live mandate; reactivation creates a new one and ends the old one.

```
Account ──(per brand)── BillingAccount ── PaymentMandate (live) + past mandates
                              │            payment standing: Good | Overdue | Suspended
                              │
                              ├── Subscription (product = Prep)     status, fee, offer, history
                              ├── Subscription (product = …later)
                              │
                              └── Charge ── ChargeLine per subscription   (append-only)
```

**Access** to a product = that product's subscription is **Active** or **Cancelling**. The billing account's standing drives subscriptions into and out of **Suspended**, so Access is decided by the subscription alone and read live (no-race invariant 14).

What the parent sees as one status on the Account & subscription page (AC-A21) combines the two: **Overdue** = subscription Active while the standing is Overdue; otherwise the subscription's own status.

---

## 3. Layers and code shape

The four rings from [ARCHITECTURE.md › Layer Map](ARCHITECTURE.md#layer-map--dependency-rule), applied to Billing. Dependencies point inward only.

```
billing/
  domain/                 ← ring 1: no I/O, no framework
    products/             Product, StandardFee (history)
    accounts/             BillingAccount, PaymentMandate, PaymentStanding, FailureEpisode, AmountChange
    subscriptions/        Subscription, status machine, FeeTerms, PaidThrough
    charges/              Charge, ChargeLine, Refund, allocation rule
    pricing/              ProRata, BillingCalendar, CoolingOff
    offers/               Offer, discount rules                       (after launch, D8)
    contract/             Access, lifecycle and notice event schemas (published language)
  application/            ← ring 2
    use-cases/            one file per command (section 6)
    queries/              billingOverview, access, back-office queries
    ports/                PaymentGateway, PaymentNotificationTranslator, repositories, … (section 7)
  adapters/               ← ring 3
    inbound/              parent server functions, payment-notification route, job and event handlers, back office
    outbound/             payment provider (gateway + translator), repositories
```

The **published contract** (`Access`, lifecycle events, billing-notice events) is the one piece other contexts compile against; it is defined once and versioned.

---

## 4. Domain layer

### 4.1 Aggregates

| Aggregate | Identity | Holds | Invariants |
|---|---|---|---|
| **Product** | `ProductId` (stable key, e.g. `prep`) per brand | Name message key, **standard fee history** (amount, currency, effective from billing date), active flag | At most one standard fee in force on any date; a new fee is scheduled at least 37 days before the billing date it starts on; an account pays it only once its own notice is proven (B15), so accounts can move on different dates |
| **BillingAccount** | `BillingAccountId`; unique on (account, brand) | Account, brand, billing day (setting, the **2nd**), **mandates** (one live at most, plus past ones), **payment standing**, the open **failure episode**, pending **amount change**, staff flags | At most one live mandate (a second activation is ended and refunded and staff are flagged); standing moves only through the rules in section 5; at most **one overdue notice and one suspension notice per failure episode**; each payment fact applied at most once (fact ID recorded in the same transaction) and a fact older than the last one applied for the same mandate and cycle never moves the state backwards |
| **PaymentMandate** *(entity inside BillingAccount)* | `PaymentMandateId` | Opaque provider reference (the provider's own token lives only in the adapter's mapping table), checkout reference, state (Pending → Live → Paused → Ended, or Pending → Abandoned), initial amount, **recurring amount**, next collection date and **collections completed** as last seen at the provider, created/ended reasons. No card details: the provider doesn't share them (spike, 2026-12-01) | Ended and Abandoned are final; only a Live or Paused mandate can be charged, updated or ended at the provider; Slaag never pauses a mandate itself (a provider pause skips a collection) |
| **Subscription** | `SubscriptionId`; unique on (billing account, product) | Product, status (section 5), **fee terms** (standard fee or, after launch, offer discount with months remaining), **paid-through date**, "has started" flag, status history with triggering fact or actor and reason, cancellation reason, suspension and cancellation dates (retention, D4) | One per billing account and product, for ever; `SubscriptionStarted` published **once** (first activation), later activations publish `SubscriptionReactivated`; Access only in Active or Cancelling; at most one offer discount per account, brand and product (after launch) |
| **Charge** | `ChargeId`; unique on the provider's payment ID | Billing account, mandate, amount, currency, date, kind (first, recurring, reactivation), **lines** (subscription, period, amount), refunds | Append-only; lines add up to the amount (otherwise an **unallocated** line and a staff flag); refunds never exceed the charge |
| **Offer** *(after launch, D8)* | `OfferId` | Product, discount (percentage or rand), discount period, sign-up window, cap, optional partner ID, terms text | Pausing or ending only stops new sign-ups; the cap is never exceeded (no-race invariant 6) |

`BillingAccount` and `Subscription` are separate aggregates: a payment fact changes the billing account in one transaction, and the effect on each subscription (Suspended, reactivated) follows through an internal domain event in its own transaction. Access is still decided only by the subscription, and both steps happen within seconds through the outbox.

### 4.2 Value objects

| Value object | Meaning |
|---|---|
| `Money` | Amount in cents + currency (ZAR in year 1) |
| `BillingDay` | Day of the month recurring charges run (the 2nd); a setting per brand with that default |
| `BillingPeriod` | From one billing date up to the day before the next |
| `PaidThrough` | Last day of the period the subscription has been paid for |
| `PaymentStanding` | Good · Overdue · Suspended (no standing before the first live mandate) |
| `FailureEpisode` | Opened by the first failed collection on a Good standing; closed by a successful payment, by suspension ending in reactivation, or by cancellation; records whether its overdue and suspension notices went out |
| `FeeTerms` | Standard (follows the product's fee) or discounted (offer, discount, months remaining; after launch) |
| `AmountChange` | New recurring amount, effective billing date, for a fee change its `noticeId` and the notice's outcome, reason (fee change, offer ended, subscription added or ended), state (Scheduled → Requested → Confirmed, or Unconfirmed → flagged) |
| `CancellationReason` | Not being used · not getting the benefit I expected · can't afford it · other (free text) · cooling-off refund · account deleted · provider cancelled |
| `PaymentFact` | Provider-neutral fact from the translator (section 4.4) |
| `CollectionCheck` | What the provider reports for a mandate after its run date: collections completed, next run date, status. Compared with the last values seen to tell a successful, failed or skipped collection |

### 4.3 Domain policies and rules

| Policy / rule | Decides |
|---|---|
| **ProRata** | First charge for a new mandate: the fee × days from today to the day before the next billing date ÷ days in that billing period, rounded to the cent. On the billing day itself, the first charge is a full month. If the result is below the provider's **R5.00 minimum**, the initial amount is **R0.00** and the first charge is the full month on the next billing date, with access from today (confirmed in the sandbox: an R0 checkout captures the card, charges nothing and activates the mandate) |
| **Reactivation charge** | Reactivation after suspension or cancellation is a new mandate with a pro-rata first charge, exactly like a sign-up. **Arrears are not collected**: the months a subscription was Suspended or Cancelled were not used |
| **Resume while Cancelling** | A new mandate with an **R0.00 initial amount** and its first collection on the next billing date, so nothing is charged for the month already paid (confirmed in the sandbox) |
| **Collection outcome** (AC-A14, A15) | Slaag works out each collection from the provider's status, not from failure notifications (the provider isn't known to send them). After a run date: **collections completed went up** → succeeded (also when a `COMPLETE` ITN arrived first); **unchanged** and the mandate still active → **failed**; status **paused** → the provider gave up. Good + failed → **Overdue**, overdue notice once. Overdue + failed again → logged only. Paused → **Suspended**, suspension notice once. Overdue + succeeded → **Good**, no notice. A failure notification, if the provider ever sends one, is applied the same way and only makes it sooner |
| **Cancellation effect** | If paid-through is in the future → **Cancelling** until then, then **Cancelled**; otherwise (e.g. while Overdue or Suspended) → **Cancelled** at once. Cancelling the last subscription ends the live mandate at the provider **immediately** (decision 2026-11-26); cancelling one of several lowers the recurring amount (D9) |
| **Cooling-off** (AC-A38) | Within **7 days** of a subscription's first charge, a system administrator can refund that charge in full; the subscription is **Cancelled** at once (reason: cooling-off refund) and Access ends. Later refunds are a staff decision, recorded the same way, with no automatic status change |
| **Recurring amount** | Sum of the active subscriptions' current fees (after any discount) on the effective billing date. Any change goes through one **AmountChange** process (section 5) |
| **Standard fee change** (AC-A39) | Applies to **every** subscription on standard fee terms; each affected billing account gets a notice and an amount change. It is scheduled **at least 37 days** before the billing date, and **takes effect only with proof** (B15): the email for that date was accepted at least 30 days before it and didn't bounce. Without proof the account keeps the old fee, its change moves to the next billing date that fits, and a new notice with the new date goes out. Discounted subscriptions keep their discount, which after launch is calculated on the new standard fee (O-B7) |
| **Allocation** | A charge is split into lines per subscription by each subscription's fee for that period; a difference becomes an unallocated line and a staff flag |
| `BillingSettings` | Decided defaults in one place: billing day 2; cooling-off 7 days; fee-change notice 30 days, scheduled at least 37 days ahead; checkout expiry 60 min; amount-change lead time 5 days before the billing date; reconciliation daily at 03:00 (Africa/Johannesburg); retention 12 months; provider minimum amount |

### 4.4 Payment facts (the translator's only output)

Two sources feed **provider-neutral facts** into the aggregates (consolidation S8): the **notification translator** (ITNs) and the **collection check** (the provider's status for a mandate, `fetch`). Every lifecycle decision lives in the aggregates.

| Fact | From | Meaning |
|---|---|---|
| `MandateActivated { mandateRef, checkoutRef, firstPayment {paymentId, amount, date} }` | First `COMPLETE` ITN of a checkout (amount may be R0.00) | The mandate is live |
| `PaymentSucceeded { mandateRef, paymentId, amount, date }` | Later `COMPLETE` ITN for the same token; or the collection check (collections completed went up) | A collection succeeded |
| `PaymentFailed { mandateRef, runDate, providerStillActive: true }` | Collection check: run date passed, collections completed unchanged, status active | A collection failed and the provider will retry |
| `MandatePaused { mandateRef }` | Collection check: status **2 (PAUSED)** that Slaag didn't request | The provider stopped collecting |
| `MandateEndedByPaymentProvider { mandateRef }` | `CANCELLED` ITN, or collection check status **4 (CANCELLED)**, that Slaag didn't request | Ended outside Slaag (payer, bank or provider) |
| `MandateEndConfirmed { mandateRef }` | `CANCELLED` ITN or status 4 after Slaag's own `endMandate` | Slaag's cancellation took effect |
| `AmountConfirmed { mandateRef, amount }` | Collection check shows the new amount (the provider sends **no** ITN for amount changes) | An amount change took effect |

**Translator and adapter rules** (from the sandbox spike, 2026-12-01; [PAYFAST-SANDBOX-SPIKE.md › Findings](../spikes/PAYFAST-SANDBOX-SPIKE.md#7-findings)):
- **Verify** every ITN: signature over the fields **in the order received** (+ passphrase), source host, then the provider's validation call. A `COMPLETE` ITN must validate `VALID`. A `CANCELLED` ITN is answered `INVALID` by the validation call, so it is trusted on signature + source and then **confirmed with `fetch`** (status 4) before it changes anything.
- **Deduplicate** by **(`pf_payment_id`, `payment_status`)**: a cancellation reuses the first payment's `pf_payment_id`.
- **Link** every ITN to its mandate by the **token** (later charges repeat the original checkout's `m_payment_id` and `custom_str1`).
- **Read the body** of every API answer: HTTP 200 can carry `{"status":"failed","code":400}` or `{"error":…}`.
- **Never pause** a mandate from Slaag: a pause skips a collection.

### 4.5 Domain events

**Published** (contract, other contexts may subscribe):

| Event | When | Consumers |
|---|---|---|
| `CheckoutStarted { billingAccount, account, brand, product, offerId? }` | A checkout is created | Marketing (`InitiateCheckout`, drop-off) |
| `SubscriptionStarted { subscription, account, brand, product, feeCharged, currency, offerId? }` | First activation of a subscription, **once** | Marketing (`Subscribe`, attribution), Notifications |
| `SubscriptionReactivated { … }` | Any later activation (from Suspended, Cancelled or Cancelling) | Marketing, Notifications |
| `SubscriptionSuspended { … }` | Subscription moves to Suspended | Marketing, Notifications |
| `SubscriptionCancelled { …, reason }` | Subscription moves to **Cancelling**, or straight to Cancelled | Marketing, Notifications |
| `AccessChanged { account, brand, product, granted }` | Access flips | Read models, caches that must drop (none in year 1; Access is read live) |
| `BillingNoticeDue { noticeId, billingAccount, account, brand, kind, data, deadline? }` | A notice a Parent should get; `noticeId` is **the same for the same failure episode and kind**, and new for a new episode (B16); `deadline` for payment overdue only: one day after the failed attempt; `kind` ∈ payment overdue · suspended (the email links to the account page, where the parent signs in and reactivates) · reactivated · cancellation confirmed · fee changing (amount, date) · refund issued · discount ending (D8) | Notifications only |

Billing notices are a separate event from the lifecycle facts: they say *what to tell the parent*, never *what state the subscription is in*. The state machine stays private.

**Internal** (inside Billing): `StandingChanged`, `MandateReplaced`, `AmountChangeDue`, `ChargeRecorded`.

---

## 5. Lifecycles

**Subscription**

| From | Trigger | To | Published |
|---|---|---|---|
| — | `StartCheckout` | Pending | `CheckoutStarted` |
| Pending | First mandate live | Active | `SubscriptionStarted` (once) |
| Active | Standing → Suspended | Suspended | `SubscriptionSuspended` |
| Active | Cancel, paid-through in the future | Cancelling | `SubscriptionCancelled` |
| Active | Cooling-off refund | Cancelled | `SubscriptionCancelled` |
| Cancelling | Paid-through date passes | Cancelled | — |
| Cancelling | Resume (new mandate, first collection on the next billing date) | Active | `SubscriptionReactivated` |
| Suspended | Cancel | Cancelled | `SubscriptionCancelled` |
| Suspended, Cancelled | Reactivation (new mandate live) | Active | `SubscriptionReactivated` |

Access: **Active** and **Cancelling**. No Access: Pending, Suspended, Cancelled. An abandoned checkout leaves the subscription Pending (or as it was) so the parent can retry.

**Payment standing (per billing account)**
```
 (none) ── first mandate live ──► Good ── payment failed, provider active ──► Overdue ── mandate paused ──► Suspended
                                   ▲                                           │                             │
                                   └────────── payment succeeded ◄─────────────┘                             │
                                   └────────── new mandate live (reactivation) ◄────────────────────────────┘
```
Further failures while Overdue are logged only. Suspended → Good only through a new mandate; the paused one is ended at the provider in the same process.

**Payment mandate**
```
 Pending ──(first payment)──► Live ──(provider pauses)──► Paused
    │                          │  ▲                          │
    └─(expired/superseded)─► Abandoned                       │
                               └──(ended by Slaag or provider)──► Ended ◄──┘
```

**Amount change** (fee change now; offers and second products later)
```
 Scheduled ──(lead time before billing date)──► Requested ──(collection check shows the new amount)──► Confirmed
                                                   └──(not confirmed the day before the billing date)──► Unconfirmed → staff flag
```

**Checkout**
```
 Started (mandate Pending, CheckoutStarted) ─┬─► payment notification: MandateActivated → Live → subscription Active
                                             └─► 60 min without activation → Abandoned (a late activation is still accepted if no other mandate is live)
```
The return from the provider's page never changes state; the page shows "confirming your payment" and polls `billingOverview` until the notification has been applied.

---

## 6. Application layer: use cases

One use case per operation. Each loads aggregates, calls domain behaviour, saves, and publishes events through the outbox; no business rules live here.

### 6.1 Checkout and activation
| Use case | Actor | Does |
|---|---|---|
| `StartCheckout(account, brand, product, offerCode?)` | Parent | Preconditions from other contexts' published interfaces: email verified (Identity), consent recorded (Account). Creates the billing account and the subscription (Pending) if they don't exist; supersedes any pending mandate; creates a Pending mandate with the pro-rata initial amount and the recurring amount; asks `PaymentGateway.startCheckout`; publishes `CheckoutStarted` |
| `StartReactivation(account, brand, product)` | Parent (account page or suspension deep link) | Same as `StartCheckout` for a Suspended or Cancelled subscription |
| `StartResume(account, brand, product)` | Parent (while Cancelling) | Pending mandate with first collection on the next billing date |
| `ExpireCheckouts` | Scheduler | Pending mandates older than 60 min → Abandoned |

### 6.2 Payment notifications and collection checks
| Use case | Actor | Does |
|---|---|---|
| `ReceivePaymentNotification(raw)` | Provider (inbound route) | Verify → store in the **inbox** with its idempotency key → acknowledge. Nothing else in the request |
| `ProcessPaymentNotification(inboxEntry)` | Job | Translate → for each fact, apply to the billing account (deduplicated, ordered) → record charges → publish internal and published events |
| `ApplyStandingToSubscriptions(StandingChanged)` | Internal event | Suspend or reactivate each subscription of the billing account; publish lifecycle events and `BillingNoticeDue` |
| `CheckCollections` | Scheduler: on each billing day + 1, then daily while any mandate is Overdue; also daily for every Live or Paused mandate | `PaymentGateway.fetchStatus` → `CollectionCheck` → facts through the same path as ITNs (section 4.4). This is the **primary** way failures and pauses are detected; unexplained differences → staff flag |

### 6.3 Parent actions
| Use case | Actor | Does |
|---|---|---|
| `StartCardUpdate(account, brand)` | Parent | `PaymentGateway.startCardUpdate(live mandate)` → link to the provider's card-update page (the provider shows the masked card there) |
| `CancelSubscription(account, brand, product, reason)` | Parent (guided journey) | Cancellation effect (section 4.3); ends the mandate at the provider through `EndMandate` when it was the last subscription; `SubscriptionCancelled`; notice: cancellation confirmed |
| `CompleteCancellations` | Scheduler, daily | Cancelling subscriptions past their paid-through date → Cancelled |

### 6.4 Mandate operations at the provider (background, retried)
| Use case | Actor | Does |
|---|---|---|
| `EndMandate(mandate, reason)` | Job | `PaymentGateway.endMandate`; ≤6 attempts over ~24 h, then staff flag. Used for cancellation, replaced mandates (reactivation), a second live mandate and account deletion |
| `ScheduleStandardFeeChange(product, amount, effectiveFrom)` | System administrator | Checks the 37 days; creates an amount change on every affected billing account; `BillingNoticeDue(fee changing)` |
| `RecordFeeChangeNoticeOutcome(FeeChangeNoticeOutcome)` | Event handler | Saves the outcome on the amount change with that `noticeId`. `notDelivered` → staff flag, so staff can contact the parent. After the new amount was already requested at the provider → the old amount is requested again (B15) |
| `PostponeUnprovenFeeChanges` | Scheduler, daily | Fee changes 30 days or less before their billing date without proof → moved to the next billing date at least 37 days away, with a new `BillingNoticeDue(fee changing)` and a staff flag |
| `RequestAmountChanges` | Scheduler, daily | Amount changes due within the lead time, and for a fee change only with proof → `PaymentGateway.changeAmount` |
| `FlagUnconfirmedAmountChanges` | Scheduler, daily | Unconfirmed the day before the billing date → staff flag (AC-A33) |

### 6.5 Staff (back office)
| Use case | Actor | Does |
|---|---|---|
| `RecordRefund(charge, amount, reason)` | System administrator | Year 1: the refund is made in the provider's own portal and recorded here; within cooling-off it also cancels the subscription at once. Later: `PaymentGateway.refund` (O-B5) |
| `ResolveBillingFlag(flag, note)` | System administrator | Closes a staff flag (unconfirmed amount change, unallocated charge, second live mandate, failed `EndMandate`, reconciliation mismatch) |
| Offers: `CreateOffer`, `PauseOffer`, `EndOffer`, `RemoveDiscount` | System administrator | After launch (D8) |

### 6.6 Account erasure
| Use case | Actor | Does |
|---|---|---|
| `EraseBillingData(AccountErasureDue)` | Event handler | Ends every live or paused mandate at the provider first (no further charges); cancels subscriptions (reason: account deleted); removes personal data (cancellation free text) and replaces identifiers with the account's **pseudonymous ID**; keeps the pseudonymised billing account, subscriptions, charges and refunds for **5 years** (PRD AC-A17), then deletes them. Ring-fenced to the brand being deleted. A mandate that can't be ended after retries is flagged to staff |

### 6.7 Queries
| Query | Used by | Returns |
|---|---|---|
| `getSubscriptionAccess(account, brand, product)` | Request-context resolver (every request), Account (adding a child needs an active subscription, AC-A5) | `Granted` · `NotActive { reason: pending, suspended, cancelled, none }` |
| `isNoticeStillTrue(noticeId)` | Notifications, just before sending | Yes or no, never the standing itself. Payment overdue: the episode is open and the account still Overdue. Suspended: still Suspended. Fee changing: the change with this notice is still planned for that date. Others: yes (B16) |
| `billingOverview(account, brand)` | Account & subscription page | Per subscription: product, **status as shown** (Active / Overdue / Suspended / Cancelling / Cancelled), fee, discount and its end (D8); next billing date and amount; pending fee change; available actions (update card always offered while a mandate is live). No card details |
| Back office: billing account timeline, flags, charges and refunds, fee schedule | System administrator | Status and standing history with triggering facts, mandates, charges, notices sent |

---

## 7. Ports (owned by the application layer)

| Port | Operations (in short) | Boundary |
|---|---|---|
| `PaymentGateway` | `startCheckout(brand, mandateSpec {initialAmount (R0 or ≥ R5), recurringAmount (≥ R5), firstBillingDate, checkoutRef, returnUrls}) → CheckoutSession`; `startCardUpdate(mandateRef) → url`; `changeAmount(mandateRef, amount)`; `endMandate(mandateRef)`; `fetchStatus(mandateRef) → CollectionCheck`; later `refund(paymentId, amount)` | Full + anti-corruption |
| `PaymentNotificationTranslator` | `verify(raw, brand) → Verified \| Rejected`; `translate(raw) → PaymentFact[]` | Full + anti-corruption |
| Repositories | `Products`, `BillingAccounts` (with mandates), `Subscriptions`, `Charges`, `PaymentNotificationInbox`, `Offers` (D8); optimistic version checks; writes per billing account and per subscription serialized | Full |
| `JobQueue` | `enqueue(job, key)`, `schedule(job, when)`; billing jobs in their own lane | Shared job service |
| `EventPublisher` | `publish(event)` in the same transaction (outbox) | Shared |
| `Clock` | `now()`, platform time zone | Partial |

The merchant credentials per brand, the provider's tokens, field names and status codes live only in the adapters.

## 8. Inbound adapters

| Inbound adapter | Driven by | Calls |
|---|---|---|
| **Parent web server functions** (web only; the Android app never calls checkout, AC-A13) | Parents | 6.1 starts, 6.3 actions, `billingOverview` |
| **Payment-notification route** | Payment provider | `ReceivePaymentNotification` |
| **Job handlers** | Job queue | `ProcessPaymentNotification`, `ExpireCheckouts`, `CheckCollections`, `CompleteCancellations`, `EndMandate`, `PostponeUnprovenFeeChanges`, `RequestAmountChanges`, `FlagUnconfirmedAmountChanges` |
| **Domain event handlers** | Outbox events | `ApplyStandingToSubscriptions`, `RecordFeeChangeNoticeOutcome`, `EraseBillingData` |
| **Back-office server functions** | System administrators | 6.5, fee schedule, timelines |
| **Published interface** (in-process) | Request-context resolver, Account, Notifications, read models | `access`, `billingOverview`, `isNoticeStillTrue` |

## 9. Outbound adapters

| Port | Adapter role | Current choice ([TECH-STACK.md](../TECH-STACK.md)) |
|---|---|---|
| `PaymentGateway`, `PaymentNotificationTranslator` | Payment provider: onsite checkout, recurring billing, subscription API, ITN notifications | PayFast, one merchant account per brand |
| Repositories, inbox | System of record | PostgreSQL (`webhook_events` inbox) |
| `JobQueue` | Queue and scheduler | pg-boss, billing lane |
| `EventPublisher` | Transactional outbox | PostgreSQL outbox |

### 9.1 The published interface

```
getSubscriptionAccess(account, brand, product) → Granted | NotActive { reason }
billingOverview(account, brand) → BillingOverview
isNoticeStillTrue(noticeId) → yes | no        (Notifications, just before sending)
```
plus the events in section 4.5. Never mandate references, provider statuses, payment standing or failure episodes.

---

## 10. End-to-end flows

**Sign-up (pilot)**
1. Parent (verified email, consent recorded) → `StartCheckout(prep)` → subscription Pending, mandate Pending (initial = pro-rata, recurring = R149 from the 2nd) → `CheckoutStarted` → Marketing sends `InitiateCheckout`.
2. Parent pays on the provider's onsite form; the return page polls.
3. Notification → inbox → `MandateActivated` → mandate Live, standing Good, charge recorded → subscription Active, paid-through = day before the next 2nd → `SubscriptionStarted` (once) → Marketing `Subscribe`; Access granted.

**Failure to suspension to reactivation**
1. 3rd of the month: `CheckCollections` finds the 2nd's collection not counted and the mandate still active → `PaymentFailed` → Overdue, `BillingNoticeDue(payment overdue)`; Access continues.
2. Daily checks while Overdue: still not counted → logged only. Counted (or a `COMPLETE` ITN) → Good, no notice.
3. A check finds the mandate paused by the provider → `MandatePaused` → Suspended → each subscription Suspended → `SubscriptionSuspended`, `BillingNoticeDue(suspended)`; children blocked on the next request.
4. Parent → `StartReactivation` → new mandate (pro-rata, no arrears) → `MandateActivated` → old mandate ended at the provider (`EndMandate`) → Good → subscription Active → `SubscriptionReactivated`, notice reactivated.

**Cancel, then change of mind**
1. Parent cancels on the 10th with a reason → mandate ended at the provider now → Cancelling until the 1st → `SubscriptionCancelled`, notice cancellation confirmed.
2. On the 20th the parent resumes → new mandate, first collection on the 2nd → subscription Active → `SubscriptionReactivated`.

**Cooling-off refund**
1. Parent asks within 7 days of the first charge; administrator refunds in the provider portal and `RecordRefund` → subscription Cancelled at once (reason: cooling-off refund), mandate ended, Access ends → notice refund issued.

**Standard fee change**
1. Administrator schedules R169 from 2 April on 20 February → every billing account on standard terms gets an amount change and a notice.
2. Notifications reports each email's outcome. An account whose email wasn't accepted by 3 March, or bounced, stays on the old fee and gets a new notice for a later billing date.
3. Five days before 2 April, for the proven ones: `changeAmount` → the collection check shows the new amount → confirmed; anything unconfirmed on 1 April → staff flag.

**Second product (later, D9)**
1. Parent adds product B on the 15th and confirms the new monthly total → subscription B Active at once, **free until the next 2nd** → amount change on the live mandate: recurring = A + B from the next 2nd → one charge with two lines from then on. No once-off charge: an ad-hoc charge on a subscription mandate always takes the recurring amount (spike). Once-off purchases go through their own checkout.

---

## 11. Open points

### Resolved (2026-11-26; B9–B14 2026-12-02)
| # | Point | Decision |
|---|---|---|
| B1 | Reactivation: new subscription or the same one? | **The same subscription for life**; each checkout creates a new **payment mandate** under the billing account; the old paused mandate is ended at the provider |
| B2 | Name for one recurring-billing agreement at the provider | **Payment mandate** (`PaymentMandate`); replaces "provider subscription" so "subscription" has one meaning |
| B3 | Room for more products, billed together | **Split from day 1:** `Subscription` per product, `BillingAccount` per account and brand with the mandate and payment standing, `Charge` with one line per subscription; one product at launch; second products and multi-line charges deferred (D9) |
| B4 | Undo a cancellation while Cancelling | The mandate is **ended at the provider at once**; resuming is a new checkout with the first collection on the next billing date |
| B5 | Refunds and invoices | **7-day cooling-off refund** of the first charge by a system administrator (subscription cancelled at once); other refunds at staff discretion; **no Slaag invoices** in year 1, the provider's receipt is the parent's record |
| B6 | Standard fee changes | **Everyone moves** to the new fee from a billing date at least **30 days** after a notice that is proven sent (B15); one amount-change process shared with offer reversion |
| B7 | Arrears on reactivation | Not collected; reactivation is a new pro-rata start |
| B8 | Who may act on billing | Any Parent member of the account; staff actions by system administrators in year 1 |
| B9 | Provider behaviour (spike O-B1, 2026-12-01) | Confirmed in the sandbox: onsite/redirect subscription checkout, ITNs with signature/source/validation, `fetch` status, amount change, pause/unpause, cancel by API with a `CANCELLED` ITN, R0 initial amount, R5 minimum. **Not available or not confirmed:** card details, card-expiry signal, failure and final-retry notifications, card-update notification. Design follows what was confirmed (decision 2026-12-02: no follow-up with the provider). Details: [PAYFAST-SANDBOX-SPIKE.md](../spikes/PAYFAST-SANDBOX-SPIKE.md#7-findings) |
| B10 | Detecting failed collections and suspension | **Collection checks** (`fetch` after each billing day and daily while Overdue) are the primary signal; failure ITNs are not relied on. The overdue notice may go out up to a day after the failed attempt |
| B11 | Card on the account page; card-expiry warnings | **Dropped:** the provider shares no card details or expiry signal. "Update card" is always offered while a mandate is live; the provider's own page shows the masked card |
| B12 | Second product mid-month (O-B2) | **No once-off charge:** the new product is free until the next billing date, then the recurring amount becomes the sum of the subscriptions (amount change). Ad-hoc charges on a subscription mandate always take the recurring amount |
| B13 | Once-off purchases | Always through their **own checkout** (card entered each time). **No tokenisation agreements** (decision 2026-12-02) |
| B14 | Mandate without an initial amount (O-B3) and first periods under the minimum (O-B4) | **R0.00 initial amount**, first collection on the next billing date (confirmed); minimum for any charge **R5.00** |
| B15 | Proof of notice and deadlines (Notifications [review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 4, 2026-12-27) | **No proof, no increase:** a fee change applies to an account only if its email was accepted at least 30 days before the billing date and didn't bounce; scheduled at least 37 days ahead, leaving a week to fix problems. The overdue notice's deadline counts from the failed attempt; the provider gives no time for it, so it is taken as the **end of the billing day** |
| B16 | One notice per failure episode (Notifications [review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 5, 2026-12-27) | `noticeId` is fixed per episode and kind, recorded with the standing change; Billing answers `isNoticeStillTrue` so an outdated email is never sent |

### Still open
| # | Open point | Suggested direction |
|---|---|---|
| O-B9 | Failure, retry and final-pause behaviour was **not observable** in the sandbox | Watch the first real failed collections in the pilot: `CheckCollections` logs every check; compare with the provider's dashboard and adjust the collection-outcome rule if the provider behaves differently |
| O-B5 | Refund by API | Year 1 records refunds made in the provider portal; add `PaymentGateway.refund` when refunds exceed a few a month |
| O-B6 | VAT registration and tax invoices | Revisit when turnover approaches the VAT registration threshold; then add an `Invoice` per charge per brand with its own numbering |
| O-B7 | Discount after a standard fee change | Percentage discounts follow the new fee; fixed-rand discounts keep the rand amount off the new fee. Confirm with D8 |
| O-B8 | Keeping financial records after account deletion | Keep charges and refunds (amounts, dates, pseudonymous ID) for 5 years; confirm with legal advice alongside POPIA |
