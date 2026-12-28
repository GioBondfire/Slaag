# Notifications Context

Logical design only: technology-neutral. Components are named by role; technology choices live in [../TECH-STACK.md](../TECH-STACK.md) (*Push*, *Transactional email*). Requirements: [../PRD.md](../PRD.md) (AC-O1–O5, O7, O8, AC-P3, AC-E7a, E16, E18, E19, E25, AC-A14–A17, A22, A27, A38, A39, AC-X1, X4, X6, AC-B1, B6). Decisions and rationale: [ARCHITECTURE.md](ARCHITECTURE.md) (Bounded Contexts, Paths that must not race, Module Design S7, Decision Log). Source layout: [NOTIFICATIONS-MODULE-STRUCTURE.md](NOTIFICATIONS-MODULE-STRUCTURE.md).

This document is the **inventory** of the Notifications context: from something happening in another context to the right person getting one email or push about it, in the right brand and language, or a recorded reason why not.

**Status: accepted by the owner (2026-12-27). First pass built:** see [NOTIFICATIONS-IMPLEMENTATION.md](NOTIFICATIONS-IMPLEMENTATION.md). Decisions N1–N34 and O-N1–O-N4 are in [section 11](#11-decisions-and-open-points). O-N5 and O-N6 are still open and hold nothing up.

---

## 0. Roles

| Role | May do |
|---|---|
| **Parent** | See and change their own mutes, per alert type and channel; receive alerts, notices and the digest |
| **Child** | Receive push on a linked Android device. No mutes, no email |
| **System administrator** | Receive staff alerts; look up what was sent to a family; send a failed notice again; clear a blocked email address |
| **Content curator** | Receive the staff alerts about content |
| **Email provider** (system actor) | Reports what happened to an email |
| **Scheduler** (system actor) | Plans due notices, sends due deliveries, starts the weekly digest, cleans up |

## 1. Scope

| In scope | Out of scope (other contexts) |
|---|---|
| Which event leads to which alert, for whom, on which channel; mutes; push registrations (which app installation reaches which User); sending push and email; retries, staleness and duplicates; the weekly digest's timing and sending; blocked email addresses; the delivery log for support; email and push templates | **Whether something happened, and its facts:** Prep (prep sessions, results, digest figures), Billing (notices), Identity (sign-in emails and their links), Account (invitations, deletion). Message lookup, brand records and language rules (Platform Config). In-app reminders on the web: the page reads Prep directly (TECH-STACK › *In-app reminders*). Technical alarms such as a full dead-letter queue: the monitoring service. Marketing emails: none in year 1 |

---

## 2. Model at a glance

Four ideas carry the design:

1. **Producers say what happened; Notifications decides who hears about it.** Other contexts publish facts and know nothing about channels, devices or mutes. One table, the **alert catalogue** (section 4.3), holds the whole mapping. A new alert is a new row plus its texts.
2. **A Notice is the thing to tell; a Delivery is one attempt to reach one address.** "Mia finished a prep session" is one Notice. An email to each parent and a push to each of their phones are its Deliveries. Each succeeds, fails or is dropped on its own.
3. **Check again just before sending.** Minutes or days pass between planning and sending. The prep session may have been done, the alert muted, the parent removed, the link replaced. Every delivery is checked again at the last moment, and its content is **read then**, from the context that owns it. So Notifications stores no results, names, addresses or links.
4. **The delivery table is the queue.** Notices and deliveries are rows with a due time. That makes a reminder for Thursday 16:00, a retry in 5 minutes and an urgent alert the same mechanism, and planning is one transaction.

```
 event from another context            scheduler (Sunday evening)
            │                                    │
            ▼                                    ▼
        ┌─────────────── Notice ───────────────────┐      one per thing to tell
        │ alert type · brand · account · subject   │
        │ due at · stale after                     │
        └───────────────────┬──────────────────────┘
                            │ planned when due: recipients × channels − mutes
             ┌──────────────┼───────────────┐
             ▼              ▼               ▼
         Delivery       Delivery        Delivery            one per address
        parent 1       parent 1        parent 2
        email          push, phone A   email (has no app)
             │              │               │
             └── check again + read content ┘
                            │
                   email or push provider ──► outcome, later feedback
```

---

## 3. Layers and code shape

The four rings from [ARCHITECTURE.md › Layer Map](ARCHITECTURE.md#layer-map--dependency-rule). Dependencies point inward only.

```
notifications/
  domain/                 ← ring 1: no I/O, no framework
    catalogue/            AlertType, the alert catalogue, audience, channel and staleness rules
    notices/              Notice
    deliveries/           Delivery, state machine, retry and duplicate rules
    preferences/          NotificationPreferences (mutes)
    push/                 PushRegistration
    email-addresses/      BlockedAddress, feedback rules
    contract/             types other contexts and apps compile against
  application/            ← ring 2
    use-cases/            one file per command (section 6)
    content/              one loader per alert family: is it still worth sending, and what does it say
    queries/              preferences, delivery history
    ports/                EmailSender, PushSender, reads of other contexts, … (section 7)
  adapters/               ← ring 3
    inbound/              event handlers, jobs, email-feedback intake
    outbound/             email and push providers, templates, repositories
```

---

## 4. Domain layer

### 4.1 Aggregates

| Aggregate | Identity | Holds | Invariants |
|---|---|---|---|
| **Notice** | `NoticeId`; unique on **source key** (event ID + alert type; for billing, Billing's `noticeId` + alert type (N25); or digest week + account + brand (N28)) | Alert type, brand (none for staff), account, subject IDs (child, prep session, assessment, …), due at, stale after, state | One source key gives one Notice, however often the event is delivered; planned at most once; holds IDs and plain values only, never a name, address, link or result |
| **Delivery** | `DeliveryId`; unique on (notice, recipient, channel, address reference) | Recipient (User, invitation or sealed delivery), channel, push registration, lane, state, attempts, next attempt, why it was dropped | At most **one email per notice and recipient**; Sent and Dropped are final; a Failed one changes only when the provider turns out to have accepted it (→ Sent) or a system administrator sends it again; a delivery known to be accepted is never sent again (N22); only one worker sends it at a time; never sent after its notice is stale |
| **NotificationPreferences** | (User, brand) | Muted (alert type, channel) pairs | Only mutable types can be muted; no record means nothing is muted; belongs to the parent, not to the account |
| **PushRegistration** | `PushRegistrationId`; unique on (installation, User, brand) | Provider address (token), the sign-in or linked device it came through, whether the phone allows notifications, last refreshed | Belongs to one User through one live sign-in or linked device; a phone used by a parent and two children holds three; a token moves with the installation when the provider replaces it |
| **BlockedAddress** | Keyed hash of the email address | Reason (does not exist, complaint), since when | An address that does not exist gets nothing more until unblocked; after a complaint only essential emails are sent; removed 12 months after the last report (N21) |

### 4.2 Value objects

| Value object | Meaning |
|---|---|
| `AlertType` | Stable key of a catalogue row, e.g. `sessionMissed` |
| `AlertClass` | **Alert** (mutable) · **Digest** (mutable) · **Essential** (never muted: sign-in, billing, account) · **Staff** (never muted) |
| `Channel` | Email · push |
| `Lane` | **Urgent** (someone is waiting on the screen: sign-in emails, invitations) · **Standard** · **Push** · **Bulk** (digest) |
| `Audience` | Who a type goes to: every parent of the account · the account owner · the child · a named User · staff with a permission · an address held by another context |
| `DeliveryState` | Section 5 |
| `DropReason` | Muted · stale · no longer true · recipient gone · no address · blocked address · no access · switched off |
| `SendOutcome` | Accepted · try again (after) · refused for good · address gone · **unknown** |
| `DigestWeek` | Sunday 18:00 to the next Sunday 18:00 in the platform time zone (Africa/Johannesburg); named by the ISO year and week of the Sunday it ends on (N28) |

### 4.3 The alert catalogue

The one place that knows which event leads to which message. **Mutable** types follow AC-O7. "Push + email" always means: push to each of the recipient's phones, plus one email; a parent without the app gets just the email (AC-O8). "Push" alone has no email version (N7).

**Prep, to parents and children**

| Alert type | Caused by | Audience | Channels | Stale after | Mutable |
|---|---|---|---|---|---|
| `testAdded` | `AssessmentAdded`, actor is a child | Parents | Push + email | 24 h | Yes |
| `testChanged` | `AssessmentChanged`, actor is a child | Parents | Push + email | 24 h | Yes |
| `sessionDue` | `SessionScheduled`; notice due at the prep session time | Parents | Push | **30 min** | Yes |
| `sessionDueChild` | The same event | Child | Push only | **30 min** | — |
| `sessionMissed` | `SessionMissed` | Parents | Push + email | 24 h | Yes |
| `sessionCompleted` | `SessionCompleted` | Parents | Push + email | 24 h | Yes |
| `portionCompleted` | `PortionCompleted` | Parents | Push + email | 24 h | Yes |
| `strategySwitched` | `StrategySwitched`, by the child or by re-planning (AC-E18, E19) | Parents | Push + email | 24 h | Yes |
| `strategySwitchSuggested` | *New:* a manual choice no longer fits (AC-E19) | Parents | Push + email | 24 h | Yes |
| `notEnoughTime` | *New:* Core facts can't all be covered (AC-E7a) | Parents | Push + email | 24 h | Yes |
| `weeklyDigest` | Scheduler, Sunday evening | Parents | Email, bulk lane | Monday 12:00 | Yes |

**Identity, Account and Billing: essential**

| Alert type | Caused by | Audience | Channels | Stale after |
|---|---|---|---|---|
| `verifyEmail`, `existingSignIn`, `googleSignIn`, `resetPassword`, `staffInvitation`, `staffInvitationExisting` | Identity's six email events, each with a `deliveryId` | The address Identity holds | Email, urgent lane | When Identity says so (`send: false`) |
| `parentInvited` | *New:* `ParentInvited { invitationId }` (AC-A1c) | The invited address, held by Account | Email, urgent lane | When the invitation ends (7 days) |
| `paymentOverdue`, `subscriptionSuspended`, `subscriptionReactivated`, `cancellationConfirmed`, `feeChanging`, `refundIssued` | `BillingNoticeDue { kind }` | **Account owner** (N8) | Email | 72 h |
| `accountDeletionStarted` | `IdentityErasureCompleted { finalDeliveryId }` | The address Identity keeps for this | Email | 24 h after the deletion is complete; until then as long as the address is kept (N26) |
| `accountDeleted` | *New:* `AccountDeletionCompleted { finalDeliveryId }`, once every step is done (AC-A17) | The same address | Email | When Identity deletes the address (30 days, N26) |

**Staff: essential, email, brand-neutral**

| Alert type | Caused by | Audience |
|---|---|---|
| `usageLimitReached` | `UsageLimitReached`, where the limit alerts staff (AC-E25) | System administrators |
| `contentBudgetReached` | *New:* Content AI spend at 80% and 100% (R24) | System administrators |
| `sourcePipelinePaused` | `SourcePipelinePaused` | Content curators |
| `questionHeld` | `ProblemReportThresholdReached` | Content curators |

Later, each a new row: discount ending (D8), the 30-day deletion warning (D4), "your textbook is now supported" (AC-C39, O-N5).

### 4.4 Domain policies and rules

| Policy / rule | Decides |
|---|---|
| **Audience** | Recipients are worked out **when the notice is planned**, not when the event arrives, so a parent added on Wednesday gets Thursday's reminder and a removed one doesn't |
| **Mutes** (AC-O7) | Per User, brand, alert type and channel. A new parent starts with nothing muted. **A mute is final:** muting push for a type doesn't turn it into email, and muting email leaves push alone. |
| **Parents without the app** (AC-O8) | Every alert to parents also goes out by email, so they miss none, **except the reminder at the prep session time** (AC-O2), which is push only. No replacement email is ever worked out. A child is never emailed; on the web the child sees in-app reminders |
| **Still worth sending** | Asked just before every send. In order: not stale → type and lane not switched off → recipient still has **the role this alert is for** (N33): a parent of the account and the child still in it; for billing, still its **owner**; for staff, active and still holding the permission → not muted since → address usable → the source context still stands by it (prep session still due, link still valid) |
| **Owner changed while a billing email waits** (N33) | The waiting delivery is dropped and one is planned for the new owner, unless the provider accepted the old one. If that is unknown, it is left to staff (N25). An owner who gets the account back gets their own delivery back; with no owner at all, it fails and Billing hears (N24) |
| **Access** | Prep alerts and the digest are sent only while the account has access. A suspended family isn't told to go and practise |
| **Retry** | Email: back-off with jitter, up to 24 h or until stale. Push: at most 3 attempts within 10 min. A refusal for good is never retried |
| **Five-minute target** (AC-O1, O4; N30) | Alerts about something that just happened are claimed **before** prep session reminders in the push lane. The clock runs from when Slaag's server learns of it (a prep session finished offline counts from the sync; the text gives the time it really finished) to the provider accepting it. A missed target is measured, never a reason to drop: the alert still goes out until it is stale |
| **Unknown outcome** | A timeout or crash after the request left means nobody knows whether it was sent. **Most types send again:** a duplicate is harmless and a missing one isn't. **Billing notices wait** for the email provider's own report, because AC-A15 allows no automatic second one (N6). After that only an administrator can send it again (N25) |
| **Billing deadlines** (N24) | The payment problem email is due within a day **of the failed payment**, not of our finding out: `BillingNoticeDue` carries that deadline. A late email is still sent while it isn't stale, and the missed deadline is listed for staff. For a fee change email, every outcome is reported to Billing, which charges nobody the new fee without proof |
| **Staff alerts name IDs** | Never a child's name or a family's address: they link to the record in the back office |
| `NotificationSettings` | Decided defaults in one place: lanes and their limits; retry delays; staleness per type; reminder spread 90 s; digest Sunday 18:00, target 20:00; feedback wait 2 min (billing 15 min); retention 90 days, billing 12 months; registrations unused for 90 days removed; feedback reports 30 days; deleted-account markers 90 days; blocked addresses 12 months after the last report |

### 4.5 Domain events

Notifications is the end of the line, with **one exception** (N24):

| Event | Meaning | Consumer |
|---|---|---|
| `FeeChangeNoticeOutcome { noticeId, outcome, at }` | What happened to one fee change email. `accepted`: the email provider took it, and when. `notDelivered`: dropped, failed, unconfirmed after the wait, or bounced. A later fact replaces an earlier one: a late acceptance after `notDelivered`, a bounce after `accepted` | Billing only |

It names no address and no parent. Any other future need (e.g. showing a bounce in the parent app) is a query, not an event.

---

## 5. Lifecycles

**Notice**
```
 Waiting ──(due)──► Planned
    └──(stale, or its account is erased)──► Dropped
```

**Delivery**
```
 Pending ──(claimed)──► Preparing ──(own it, time left)──► Dispatching ──► Sent
    ▲                     │   │                                │  │
    │                     │   └──► Dropped, with a reason      │  ├──► Failed       refused for good, attempts used up
    ├── claim ended, ◄────┘        (the check says no)         │  │
    │   or a read failed                                       │  └──► Unconfirmed  outcome unknown, or the claim ended
    └── try again later ◄──────────────────────────────────────┘          │
                                                                          │
             provider reports it: Sent ◄──────────────────────────────────┤
             no report in 2 min: Pending ◄────────────────────────────────┤ types that may repeat
             no report in 15 min: Failed + staff flag ◄───────────────────┘ billing notices
```
A claim is a lease. **What an ended lease means depends on the state** (N23): in Preparing nothing was sent, so the delivery goes back to Pending; in Dispatching it may have been, so it becomes Unconfirmed.

**Sent** means the provider accepted it. **Acceptance and non-delivery are separate facts**, each kept on the delivery with the attempt it belongs to: an email can be accepted now and bounce later, and staff see both.

**Acceptance counts whenever it arrives** (N22), also while the delivery is still Dispatching or already Failed. It is looked up when a lease ends, before every retry and before a staff resend; if it is there, the delivery becomes Sent and nothing is sent.

**Push registration**
```
 (none) ──(app opens, signed in)──► Active ──► removed: sign-out · unlinked · provider says the address is gone ·
                                     ▲   │               sign-in no longer live · unused for 90 days · erasure
                                     └───┘ refreshed at each app start
```

---

## 6. Application layer: use cases

Each loads aggregates, calls domain behaviour and saves. No provider is ever called inside a transaction.

### 6.1 From an event to deliveries
| Use case | Actor | Does |
|---|---|---|
| `RecordNotice(event)` | Event handler | Looks up the catalogue rows for this event and writes one Notice each, unless the source key exists or the account is marked deleted in that brand (N27; the two deletion emails are exempt). **Nothing else:** the outbox relay waits for its handlers, so no rendering, no reads of other contexts and no provider calls here |
| `PlanDueNotices` | Scheduler, about every second | For notices that are due: recipients → channels → mutes → Deliveries, all in one transaction per notice. **Whatever is left out is saved too**, with its reason: muted, no phone registered, no usable address, no access (N34). Prep session reminders get a random delay of up to 90 s to spread the burst |
| `StartWeeklyDigest(week)` | Scheduler, Sunday 18:00 | One Notice per account **and brand** with access in that brand, in pages; source key = week + account + brand, so a restart continues where it stopped. Target: all sent by 20:00; retries until Monday 12:00 count as late and are counted for staff; then skipped (N28) |

### 6.2 Sending
| Use case | Actor | Does |
|---|---|---|
| `SendDueDeliveries(lane)` | Scheduler, one loop per lane | Claims a few due deliveries (Preparing) → for each: still worth sending? → load the content → render → **confirm the claim is still its own, renew it and mark Dispatching** → send → record the outcome. A worker that lost its claim or has too little time left stops without sending (N23). Claims, the dispatch mark and outcomes are short transactions of their own |
| `ResolveUnconfirmed` | Scheduler, each minute | Looks for a saved acceptance first, then applies the unknown-outcome rule |
| `ReceiveEmailFeedback(raw)` | Email provider | Checks the signature and topic on the original bytes → keeps only our delivery ID, the kind, time and reason, and, for a permanent bounce or a complaint, the **keyed hash of the address the report names** → stores them → acknowledges. The original report is never stored or logged. A repeated report is recognised by the report's own ID, never by the email's, so a "sent" report can't hide a later bounce (N21) |
| `RecordEmailFeedback(entry)` | Job, from the feedback inbox | Picks up every unprocessed entry, also after a crash. Matches the report by **our** delivery ID; saves acceptance or non-delivery **whatever state the delivery is in**, and moves Unconfirmed or Failed to Sent on acceptance (N22); blocks an address after a permanent bounce or a complaint |

### 6.3 Parents and devices
| Use case | Actor | Does |
|---|---|---|
| `SetMute(alertType, channel, muted)` | Parent | Their own preferences in this brand; refuses a type that can't be muted |
| `MuteFromEmail(token)` | Anyone holding the digest's unsubscribe link | Mutes only that type's email for that User and brand. Two links (N32): the one **in the email** opens a page, keeps its token after `#` and acts on a button press; the one **in the email's headers** is for the mail program's one-click POST and carries its token in the address, where the server can read it. Opening either (GET) changes nothing; repeating is harmless. For a User who is erased or no longer a parent in the brand, the answer is the same and nothing is stored (N27) |
| `RegisterPush(installation, token, previousToken?, allowed)` | Parent or child, Android app | Creates or refreshes the registration for **the signed-in actor**; User and sign-in come from the actor, never from the request. A child in child mode on a parent's phone registers nothing: the parent's own registration already reaches that phone. A new token replaces the old one on **every** registration of that installation in that brand, in one transaction (N33), if the app shows the old token: the installation ID alone proves nothing |
| `UnregisterPush(installation)` | Parent or child, at sign-out | Removes that User's registration on that installation |

### 6.4 Clean-up and erasure
| Use case | Actor | Does |
|---|---|---|
| `RemovePushForDevice(DeviceRevoked \| LinkedDeviceDeleted)` | Event handler | Removes the registration that came through that linked device; a sibling's stays |
| `EraseNotificationData(AccountErasureDue)` | Event handler, repeatable | **Marks the account deleted in that brand** (account ID and brand only, kept 90 days), then deletes its notices and deliveries there, waiting invitations included (AC-A17). Mutes and registrations belong to a person, not an account: they go only for the members who, **according to Account, belong to no other account in that brand** (N27). Other brands are untouched. The two deletion emails are kept out of it: they start later and hold only the deletion ID and the delivery ID |
| `EraseUserNotifications(UserErased)` | Event handler | Deletes everything still held for that User, in every brand |
| `PurgeOldRecords` | Scheduler, daily | Applies the retention settings |

### 6.5 Staff
| Use case | Actor | Does |
|---|---|---|
| `SendAgain(delivery, reason)` | System administrator | Refused if the provider is known to have accepted it. Otherwise a Failed essential delivery → Pending. If the first outcome is unknown, the screen warns that the parent may get it twice, and the administrator confirms with a reason (N25). Who, when, why and the outcome are kept. The send still checks that the email is true |
| `UnblockAddress(user, reason)` | System administrator | Lets email through again, after the parent confirms the address works. Who, when, why and the outcome are kept. It doesn't resend an expired link: the parent asks for a new one (N34) |

### 6.6 Queries
| Query | Used by | Returns |
|---|---|---|
| `getPreferences()` | Parent's settings screen | Every mutable type with its state per channel; whether this parent has a phone that receives push; whether their email address is blocked |
| `deliveryHistory(account)` | Back office, support | What was sent, to whom (User), when, on which channel, with the outcome or the reason it wasn't, **including what planning left out**, and staff actions on it (N34). Never the text, the address or a link |
| `failedEssentials()` | Back office | Essential messages (sign-in, billing, invitation, deletion) that need someone: failed, never confirmed, **bounced after acceptance**, or not sent because the address is blocked or missing or it was too late. Not those that were no longer true (N34) |

---

## 7. Ports (owned by the application layer)

| Port | Operations (in short) | Boundary |
|---|---|---|
| `EmailSender` | `send({ deliveryId, brand, to, subject, html, text, unsubscribe? }) → SendOutcome` | Partial |
| `PushSender` | `send({ noticeId, brand, token, alertType, title, body, opens, expiresAt }) → SendOutcome` | Partial |
| `MessageRenderer` | `email(type, content, { brand, language })`, `push(type, content, { brand, language })` | Partial: until Platform Config's `Messages` exists, this is where texts come from |
| `EmailFeedbackTranslator` | `verify(raw) → Verified \| Rejected`; `translate(raw) → Feedback[]` | Anti-corruption |
| `IdentityReads` | `takeDelivery`, `finishDelivery` (exist); `getEmailAddress`, `isPushHolderLive`, `getStaffWith(permission)` (new, section 9.2) | In-process |
| `AccountReads` | Parents and owner of an account in a brand; is this child still in it; a child's first name; language; `takeInvitation` | In-process; Account isn't built |
| `PrepReads` | `isSessionDue(session, revision)` (N31); facts for each alert type; digest figures for an account, **brand** and week | In-process; Prep isn't built |
| `BillingReads` | `getSubscriptionAccess(account, brand, product)`; `isNoticeStillTrue(noticeId)` (N25) | In-process; Billing isn't built |
| Repositories | Notices, deliveries, preferences, registrations, blocked addresses, feedback inbox | Full |
| `AddressHasher`, `UnsubscribeTokens` | Keyed hash of an address; signed token naming User, brand and type | Partial |
| `Clock`, `FeatureFlags`, `JobQueue` | As elsewhere; flags switch off a lane or an alert type | Shared |

If a read port can't answer, the delivery goes back to Pending and is tried again with growing pauses until it is stale. It is never sent on a guess. An essential delivery that goes stale this way is listed in `failedEssentials` (N23).

## 8. Inbound adapters

| Inbound adapter | Driven by | Calls |
|---|---|---|
| **Event handlers** | Outbox relay | `RecordNotice`, 6.4 |
| **Sending and planning loops** | Worker | `PlanDueNotices`, `SendDueDeliveries` per lane |
| **Jobs** | Job queue | `StartWeeklyDigest`, `ResolveUnconfirmed`, `RecordEmailFeedback`, `PurgeOldRecords` |
| **Parent web server functions** | Parents | Preferences |
| **Mobile API** | Android app | Preferences, `RegisterPush`, `UnregisterPush` |
| **Email-feedback route** | Email provider | `ReceiveEmailFeedback`. Nothing else in the request |
| **Unsubscribe route** | Email link, mail program | `MuteFromEmail` |
| **Back-office server functions** | System administrators | `deliveryHistory`, `failedEssentials`, `SendAgain`, `UnblockAddress` |

## 9. Outbound adapters and interfaces

### 9.1 Adapters

| Port | Current choice ([TECH-STACK.md](../TECH-STACK.md)) | What the adapter must do |
|---|---|---|
| `EmailSender` | Amazon SES, EU region, a verified domain per brand | Attach our `DeliveryId` as a message tag, so feedback can be matched without storing SES's own ID. Staff emails use a platform sender with no brand |
| `EmailFeedbackTranslator` | SES events through SNS | Check the SNS signature and accept only our own topics. **Needs send and delivery events, not only bounces and complaints,** or an unknown outcome can't be settled |
| `PushSender` | FCM HTTP v1, one Firebase project per brand | Use the notice ID as the notification's tag, so a repeat replaces the first on the phone. Set an expiry from the staleness rule. Hide the content on a locked screen |
| `MessageRenderer` | React Email templates, Paraglide messages | HTML and plain text for every email |
| Repositories | PostgreSQL schema `notifications` | Claims with row locks that skip locked rows |

### 9.1a What a tap opens (N29)

A push carries its visible text and `opens { screen, reference }`: an opaque ID, never weak topics, the next step, a name in the data part, or a sign-in link. An email's link names the same screen and reference on the web. **The app or page asks for access afresh on every open;** the alert itself grants nothing.

| Situation | What opens |
|---|---|
| Signed-in parent of that child | The screen, e.g. the prep session's result |
| Child mode | Biometrics or screen lock first (Android), signing in again first (web), as AC-A11; then the screen |
| Signed out | Sign-in first, then the screen if they still have access |
| No longer a member of that account | Home, with "This is no longer available" |
| No access (suspended or cancelled) | The neutral "account not active" message (AC-A13) |

Each brand has its own app and Firebase project, so a push opens only that brand's app. The text is hidden on a locked phone. **Accepted:** on an unlocked phone, whoever holds it can read the first name and score.

### 9.2 What Notifications needs from other contexts

These are **requests to those contexts**, to settle when each is built.

| Context | Needs | State |
|---|---|---|
| **Identity** | In `IdentityForNotifications`, next to `takeDelivery` and `finishDelivery`: `getEmailAddress(user)` (only a proven address), `isPushHolderLive(signIn \| linkedDevice)`, `getStaffWith(permission)` (active staff only) | Small addition to built code |
| **Usage Limits** | Publish `UsageLimitReached` on the first breach. The design promises it; the code doesn't publish it yet | Gap in built code |
| **Content** | An event at 80% and 100% of the monthly AI budget | Small addition |
| **Account** | `AccountForNotifications` (reads in section 7, and `isParentInBrand(user, brand)` for old unsubscribe links, N27); `ParentInvited { invitationId, account, brand, language }`, with the address collected at send time as for Identity; `AccountDeletionCompleted { deletionId, finalDeliveryId, brand, language }`, `membersLeavingBrand` in `AccountErasureDue`: the members with no other account in that brand (N27); a check that an invitation is still open; `AccountDeletionCompleted` published only once every participant (Identity, Billing, Marketing and the others) has reported its part done; staff warnings on day 7 and 21 of an unfinished deletion (N26) | Account not designed yet |
| **Prep** | `PrepForNotifications` (reads in section 7); events `StrategySwitchSuggested` and `NotEnoughTime`; `SessionScheduled { session, revision, child, account, brand, scheduledAt }` again whenever the time changes, with a new `revision` each time; the rules in section 9.2a | Prep not designed yet |
| **Billing** | `BillingNoticeDue` with `noticeId` (the same for the same failure episode and kind) and, for a payment problem, `deadline`; `isNoticeStillTrue(noticeId)` (N25); handles `FeeChangeNoticeOutcome` (N24) | Designed; Billing isn't built |

### 9.2a What Prep decides about a prep session's time (N31)

Notifications passes these on and decides none of them. They are requirements for Prep's design. The examples have a prep session at 16:00.

| Situation | What Prep says | What people hear |
|---|---|---|
| Moved to 17:00 and back to 16:00 | A new `revision` per move; only the latest is due | One reminder |
| A full prep session completed at 14:00 the same day | Not due; not missed (AC-O3) | "Completed" only |
| Only part of the scope practised at 14:00 | Still due (AC-O3) | The reminder |
| Started at 17:59 | Not missed: started within 2 hours | No missed alert |
| Can't start because of the daily limit | Missed (AC-E25) | "Missed" |
| Practised offline in time, synced after 18:00 | `SessionMissed` at 18:00, then the log is corrected and `SessionCompleted` carries the real time | "Missed", then "completed" with the real time. Accepted: waiting longer would make every missed alert late |
| A parent switches the strategy | No `StrategySwitched` alert trigger for a parent's own choice | Nothing |

`PortionCompleted` content has the portion's mastery and what comes next (AC-E16); `StrategySwitchSuggested` has the suggested strategy (AC-E19).

### 9.3 The published interface

One object per kind of caller, as Identity does:

```
NotificationsForParentScreens   getPreferences(actor), setMute(actor, …)
NotificationsForDevices         registerPush(actor, …), unregisterPush(actor, …)
NotificationsForEmailLinks      muteFromEmail(token), receiveFeedback(raw)
NotificationsForBackOffice      deliveryHistory(actor, account), failedEssentials(actor),
                                sendAgain(actor, …), unblockAddress(actor, …)
NotificationsForWorker          the loops, jobs and event handlers
```

**No `notify()` for other contexts** (N2). They publish events. Billing alone also handles one event from here (section 4.5).

---

## 10. End-to-end flows

**A parent verifies their address** (the first flow to build)
1. Identity stores the link encrypted and publishes `EmailVerificationRequested { deliveryId, … }`.
2. `RecordNotice` → `PlanDueNotices` → one Delivery in the urgent lane, holding only Identity's `deliveryId`.
3. Just before sending, `takeDelivery` returns the address and link, or `send: false` if a newer link replaced it → Dropped (no longer true).
4. Rendered in memory, sent, `finishDelivery(sent)`. The link and address were never stored, logged or queued by Notifications.
5. If the worker dies between 4's send and its record, the delivery is Unconfirmed. After the wait it is taken again: still there → sent again (harmless); gone → Dropped.

**A prep session reminder**
1. `SessionScheduled` for Thursday 16:00 → two waiting Notices, due then, for the parents and the child.
2. The child practises at 14:00. At 16:00 `isSessionDue` says no → Dropped. Nobody is reminded of a finished prep session (AC-O3).
3. If the prep session moves to 17:00, a second Notice exists for 17:00, and the 16:00 one is dropped because its revision is no longer the latest (N31).
4. Otherwise: push to the child's linked phone and the parents' phones. A parent without the app gets nothing now, and the completed or missed email later (AC-O2). Anything not sent by 16:30 is dropped.

**A payment fails**
1. Billing writes `BillingNoticeDue { paymentOverdue }` once per failure episode (invariant 5).
2. One Notice, one email to the account owner. Redelivery of the event, or a second event for the same episode and kind, finds the source key and does nothing. Just before sending, `isNoticeStillTrue` is asked: a payment that succeeded meanwhile → Dropped.
3. If the email provider times out, the delivery waits up to 15 min for the provider's report. Reported → Sent. Not reported → Failed and listed for staff (`failedEssentials`), who can send it again knowingly.

**An account is deleted**
1. `AccountErasureDue` → everything held for that account and brand is deleted. Memberships ended first, so a late Prep event finds no recipients.
2. `IdentityErasureCompleted { finalDeliveryId }` → "your account is being deleted" to the address Identity kept. `finishDelivery` is **not** called, whether it was sent or failed: the address is still needed.
3. When every step is done, including Marketing's audience removal, Account publishes `AccountDeletionCompleted` → the last email waits until the first is sent or has failed for good, at most 24 h; after that the first is dropped and never sent (also if its event arrives later) → "your account has been deleted" → `finishDelivery`, and the last copy of the address goes.
4. If a step is stuck, Account warns staff on day 7 and day 21. On day 30 Identity deletes the address regardless; the last email then can't be sent, and that is recorded (N26).

---

## 11. Decisions and open points

### Needs the owner's decision

Each has a default, so building can start.

| # | Question | Recommendation (used in this design) |
|---|---|---|
| O-N5 | **The "notify me" list for unsupported textbooks** (AC-C39) has no owner | Account keeps the list, Content announces a supported textbook, Notifications sends. Not in v1 of this context |
| O-N6 | **A child who edits a test five times** causes five alerts | Send each in v1. If it annoys, wait 2 minutes and merge unsent changes to the same test |

### Decided by the owner

| # | Question | Decision |
|---|---|---|
| O-N1 | How much about a child goes in a push, which passes through Google and can show on a phone's screen? | **First name and score** (owner, 2026-12-27). Weak topics and the next step only in the email and in the app. The privacy notice must say that Google handles this text |
| O-N2 | Who gets billing emails when there are two parents? | **Only the account owner** (owner, 2026-12-27): only they can pay, update the card or cancel (AC-A1c) |
| O-N3 | Quiet hours? | **None in v1** (owner, 2026-12-27). A prep session set for 19:30 and missed gives an alert at 21:30; parents can mute it |
| O-N4 | Should a parent without the app get an email at every prep session time (AC-O2 with O8)? | **No** (owner, 2026-12-27). The reminder is push only; these parents still get the completed and missed emails. Rejected: an email each time (often read too late, several a week per child); one morning email with the day's prep sessions (a new kind of message; can be added if parents ask) |

### Design decisions

All accepted by the owner, 2026-12-27.

| # | Decision | Why | Rejected |
|---|---|---|---|
| N1 | One **alert catalogue** maps events to messages (S7) | A new alert touches one table and its texts | Producers naming recipients and channels |
| N2 | **No `notify()` for other contexts**; ARCHITECTURE listed one until then | With events only, a producer can't bypass audience, mutes or duplicate checks | A public `notify(recipient, …)`, which hands the audience decision back to producers |
| N3 | **Notice and Delivery are separate** | One phone failing must not repeat the email or the other phone | One record per message with a list of outcomes |
| N4 | **Notifications' own tables are the queue**; the job queue only runs scheduled jobs (TECH-STACK had pg-boss jobs send) | Planning is one transaction; reminders can wait days and be dropped; support sees the queue; the shared `JobQueue.enqueue` doesn't join the caller's transaction today. Content collects AI results in the same way | One queue job per message, kept in step with a delivery row |
| N5 | **Content is read at send time**; notices hold IDs | Nothing to erase but IDs; texts are never out of date; one rule covers secrets and results | Copying names and results into the payload |
| N6 | **Unknown outcome:** send again, except billing notices, which wait for feedback | No email provider promise makes "exactly once" possible; the choice is which mistake is worse for each type | Always retry (breaks AC-A15); never retry (loses alerts) |
| N7 | **No replacement emails:** a type either sends email or it doesn't. Only the prep session reminder doesn't (O-N4) | Every other alert already sends email to every parent, so nothing is left to replace | Working out per person whether push would arrive |
| N8 | **Alerts go to every parent, billing only to the owner** | Both may manage children; only one can pay | — (O-N2) |
| N9 | **Mutes belong to the person**, per brand | Two parents may want different things | Per account |
| N10 | **Recipients are resolved when due**, and checked at sending | Memberships change between Monday's event and Thursday's reminder | Resolving when the event arrives |
| N11 | **No Prep alerts without access** | Reminding a suspended child who can't get in is unkind and pointless | Leaving it to Prep's schedule |
| N12 | **Email addresses are never stored**: read from Identity for each send, blocked ones kept as a keyed hash | One home for personal details; an address change works at once | A copy per recipient |
| N13 | **Push registrations belong to Notifications**, tied to a sign-in or linked device | Tokens are a sending detail; unlinking a device must also silence it | Tokens on Identity's linked devices |
| N14 | **One registration per User and installation** | Siblings share phones; unlinking one must not silence the other | One per phone |
| N15 | **Four lanes with their own limits** | A slow digest must not delay a verification email or a reminder | One queue with priorities |
| N16 | **Digest per account and brand (N28), one email per parent, covering all children** | One Sunday email, not three | One per child |
| N17 | **Unsubscribe link in the digest only**; other alerts link to the settings screen | It is the only bulk email; a forwarded alert shouldn't let others mute it | A link in every email |
| N18 | **Two deletion emails from one kept address** (section 10) | AC-A17 asks for both, and Marketing needs the address in between | Finishing after the first, which would also break the audience removal |
| N19 | **Email templates in their own package**, with their own gallery | Emails can't use CSS variables or Mantine; the core stays free of React | Templates inside `packages/core` |
| N20 | **Staff alerts for business events only**; technical alarms stay with monitoring | An alarm about failing email can't depend on email | Everything through Notifications |
| N21 | **Provider reports are reduced to the fields we need on arrival**; a blocked address is hashed from the address in the report, not the User's current one; repeats are recognised by report ID; hashes go after 12 months ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 1; owner, 2026-12-27) | Keeping the full report would store addresses past an account deletion (AC-A17) and break N12 | Keeping the raw report for 30 days |
| N22 | **A provider's acceptance is saved whenever it arrives and checked before any repeat**; acceptance and non-delivery are separate facts; Identity's `finishDelivery` also runs when the outcome is learned from a report, except after the first deletion email (N18) ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 2; owner, 2026-12-27) | A report can overtake the worker's own result; ignoring it would send a billing email twice | Using reports only for Unconfirmed deliveries |
| N23 | **Prepare first, then mark "dispatching", then send**; the mark needs a live claim with enough time left. **Accepted remainder:** a worker frozen between its last check and the send can still cause a duplicate; no call to an outside service can rule that out ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 3; owner, 2026-12-27) | Tells "certainly not sent" from "maybe sent", so only real doubts wait for a report or for staff | One lease over the whole attempt |
| N24 | **Billing emails are measured from the right moment, and a fee change needs proof.** The payment problem deadline counts from the failed payment. Notifications reports every fee change email's outcome to Billing; "sent" means accepted by the email provider and not bounced ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 4; owner, 2026-12-27) | AC-A39 promises 30 days counted from the email, and only Notifications knows when, or whether, it went out | Billing assuming the email went out when it scheduled the change |
| N25 | **One billing email per failure episode and kind; asked again before sending; never repeated automatically when unsure.** An administrator may send it again after a warning, with a reason. The reactivation button is a plain link to the account page, behind sign-in, so no secret link exists. **Accepted remainder:** that choice can cause a duplicate ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 5; owner, 2026-12-27) | An event ID can't tell that two events are about one problem, and access alone can't tell Overdue from recovered | Never allowing a resend: a parent could then miss the suspension email for good |
| N26 | **The deletion emails keep their order, and the address lives as long as the deletion needs, 30 days at most.** The last email waits for the first, up to 24 h; the address goes after the last email, never after the first; staff are warned on day 7 and 21 ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 6; owner, 2026-12-27) | Separate deliveries could arrive reversed or wipe the address too early, and a stuck step can outlast 7 days | 7 days; keeping the address without a limit |
| N27 | **A deleted account leaves a marker, and a person's settings outlive an account they leave** while they belong to another one in that brand. The marker holds the account ID and brand for 90 days ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 7; owner, 2026-12-27) | A late event would bring back records of a deleted account; mutes and phones are kept per person and brand, so deleting them with one account would silence another family | Relying on there being no parents left to tell |
| N28 | **The digest belongs to one brand and one week.** Access, children, figures, language, sender, links and mutes all come from that brand; the week runs Sunday 18:00 to Sunday 18:00; all sent by 20:00, late until Monday 12:00 ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 8; owner, 2026-12-27) | Accounts are shared across brands but figures aren't (AC-B5a, B6): one key per account would let one brand block another | One digest per account across brands |
| N29 | **An alert grants nothing: every tap checks access again** (section 9.1a) ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 9; owner, 2026-12-27) | A push stays on a phone after a parent leaves the account, signs out or hands the phone to a child | Trusting the link; recalling old pushes, which can't be guaranteed |
| N30 | **Five-minute alerts go before reminders in the push lane, and the five minutes are measured** per channel, from the server learning of the event ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 10; owner, 2026-12-27) | About 9,000 reminders can fall due in the same minutes; a 24 h staleness limit says nothing about five minutes | A lane of its own for these alerts: more to run, for the same effect |
| N31 | **Each move of a prep session gets a new revision, and only the latest can remind.** Prep decides due and missed (section 9.2a); a missed alert for an offline prep session is corrected after the sync ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 11; owner, 2026-12-27) | Comparing times would send two reminders when a prep session moves away and back | Comparing the scheduled time; waiting longer before every missed alert |
| N32 | **Separate links for people and for mail programs** to unsubscribe. Both tokens can only stop one User's digest email in one brand. The header link's token is removed from every log. **Accepted:** whoever gets a forwarded digest could unsubscribe the parent, who can undo it in settings ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 12; owner, 2026-12-27) | A mail program's request leaves out everything after `#`, so one link can't serve both | One link for both; acting on opening, which link scanners would trigger |
| N33 | **The exact role is checked just before sending**, and a waiting billing email follows the ownership. **A push token belongs to the installation:** renewed for all its Users at once, removed only if the refusal is about the current one ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 13; owner, 2026-12-27) | Being a member isn't being the owner or still being staff; siblings share one token | Checking membership only |
| N34 | **Every message that isn't sent leaves a reason**, and unsent essential messages that need someone are listed for staff; staff actions are recorded ([review](NOTIFICATIONS-LOGICAL-DESIGN-REVIEW.md) finding 14; owner, 2026-12-27) | "Why didn't I get it?" must have an answer, and a blocked address would otherwise hide a parent who can't sign up | Recording only what was sent or failed |

### No-race rules (for ARCHITECTURE › Paths that must not race)

| Rule | Race | Enforcement |
|---|---|---|
| One Notice per event and alert type; for billing, per failure episode and kind | The event is delivered twice, or Billing publishes the same problem twice | Unique source key |
| One email per notice and recipient | A crash or a second worker plans the same notice again | Unique (notice, recipient, channel, address reference) |
| A late "address gone" never removes a renewed push registration | The reply for the old token arrives after the phone got a new one | Removal is conditional on the token the reply is about still being the stored one |
| Nothing is recorded or sent for a deleted account | An event or the planner races the erasure, or an event is replayed afterwards | `RecordNotice`, `PlanDueNotices` and `EraseNotificationData` take the same lock per account and brand and check the marker; the check just before sending looks at it again |
| A delivery is sent by one worker at a time | Two workers pick the same row, or a slow worker resumes after its claim ended | Conditional claim with a lease; the move to Dispatching and the outcome are accepted only from the lease holder |
| A known acceptance is never lost and never followed by another send | A report arrives before the worker saves its result, or after the delivery was marked Failed | The report and the worker's outcome both update the delivery under its row lock, through one shared rule; every claim, retry and resend checks acceptance in the same transaction |

---

## 12. Build order

Each step works on its own.

| Step | Delivers | Needs |
|---|---|---|
| **1. Sign-in emails** | Notices, deliveries, urgent lane, email sending and feedback, templates for Identity's six emails | Identity only. **Unblocks every parent sign-up** ([IDENTITY-BUILD.md › Left to do](IDENTITY-BUILD.md#left-to-do)) |
| **2. Billing, invitations, deletion** | Essential notices, unknown-outcome rule for billing, deadlines and `FeeChangeNoticeOutcome` | Account, Billing |
| **3. Push and Prep alerts** | Registrations, push lane, mutes, reminders. With Prep this completes the tracer bullet | Prep, Account, the Android app |
| **4. Staff alerts** | Usage limits, Content | Small additions to both |
| **5. Weekly digest** | Bulk lane, unsubscribe | Prep; due at launch (February 2027) |
