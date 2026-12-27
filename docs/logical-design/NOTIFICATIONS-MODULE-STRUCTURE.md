# Notifications Module: Folders and Files

The planned source layout for the Notifications context, file by file. It follows the inventory in [NOTIFICATIONS-CONTEXT.md](NOTIFICATIONS-CONTEXT.md) (decisions N1–N34), the repository layout in [../TECH-STACK.md](../TECH-STACK.md), and the conventions the Content and Identity code already use ([CONTENT-MODULE-STRUCTURE.md](CONTENT-MODULE-STRUCTURE.md), [IDENTITY-MODULE-STRUCTURE.md](IDENTITY-MODULE-STRUCTURE.md)).

**Status: accepted by the owner (2026-12-27). First pass built:** see [NOTIFICATIONS-IMPLEMENTATION.md](NOTIFICATIONS-IMPLEMENTATION.md). Names may change, but the **rings, the dependency direction and the boundaries must not**. The tree is a target map, not a scaffold: create a file when its build step needs it ([build order](NOTIFICATIONS-CONTEXT.md#12-build-order)). Files marked **①** belong to step 1, the sign-in emails.

## Rules this layout enforces

Every rule in [CONTENT-MODULE-STRUCTURE.md › Rules this layout enforces](CONTENT-MODULE-STRUCTURE.md#rules-this-layout-enforces) applies unchanged. Notifications adds these:

- **Three entry points, each for one kind of caller**, enforced by `@slaag/core`'s `exports` list and the dependency rules:

  | Import path | Contains | Who may import it |
  |---|---|---|
  | `@slaag/core/notifications` | `public/`: **types only**, one interface per kind of caller, and the alert types | Each app |
  | `@slaag/core/notifications/server` | `createNotificationsAdapters(options)`, `createNotificationsApplication(adapters)` | Only the apps' composition roots |
  | `@slaag/core/notifications/worker` | Event handlers, loops and jobs | Only `apps/worker` |

  There is also `@slaag/core/notifications/testing` (the fakes), for tests only, as for Content and Identity.

- **No other context imports Notifications.** They publish events (N2). The dependency rules refuse any import from `content/`, `identity/` and later contexts. **One exception:** Billing may import the event type `FeeChangeNoticeOutcome` from the public entry point, and nothing else (N24).
- **One file knows each provider.** Only `adapters/outbound/email-sender/` imports the SES library, only `push-sender/` the FCM one, and only `email-feedback/` knows SNS. Provider IDs never leave them.
- **Secrets and addresses live only in memory, only while sending.** `application/content/` returns them and `adapters/outbound/` uses them. They are never saved, logged, put in an error message or passed to a job. The type that holds them (`ReadyEmail`) refuses to be serialised, and a test searches tables and logs for them.
- **No provider call inside a transaction**, and no provider call, rendering or read of another context in an event handler: the outbox relay holds its rows while handlers run (`packages/core/src/shared/adapters/drizzle/outbox-relay.ts`).
- **The catalogue is data.** `alert-catalogue.ts` holds one row per alert type and no logic. A type without a content loader, a template or a text in every enabled language fails the build or a test.

## Where the Notifications code lives

```
slaag/
├── packages/
│   ├── core/src/notifications/              ← the Notifications context
│   ├── notification-templates/              ← NEW package: email and push texts and layout (N19)
│   ├── db/src/schema/notifications/         ← Drizzle tables (+ shared migrations/)
│   ├── contracts/src/notifications/         ← Zod schemas for the mobile API and server functions
│   ├── brands/build-email.mjs               ← NEW: generates dist/slaag.email.ts from slaag.json
│   └── i18n/messages/{af,en}.json           ← new keys: notif_email_*, notif_push_*, notif_type_*
├── apps/
│   ├── web/src/                             ← preferences, push registration, feedback and unsubscribe routes
│   ├── backoffice/src/                      ← delivery history, failed notices, blocked addresses
│   └── worker/src/notifications/            ← registers handlers, loops and jobs
└── docs/logical-design/                     ← NOTIFICATIONS-CONTEXT.md, this file
```

## `packages/core/src/notifications/`

```
notifications/
├── index.ts                                 ← @slaag/core/notifications: re-exports public/ only ①
├── server.ts                                ← @slaag/core/notifications/server ①
├── worker.ts                                ← @slaag/core/notifications/worker ①
│
├── public/                                  ← PUBLISHED INTERFACE: types only
│   ├── for-worker.ts                        ← NotificationsForWorker ①
│   ├── for-email-links.ts                   ← NotificationsForEmailLinks: receiveFeedback ①, muteFromEmail
│   ├── for-back-office.ts                   ← NotificationsForBackOffice
│   ├── for-parent-screens.ts                ← NotificationsForParentScreens
│   ├── for-devices.ts                       ← NotificationsForDevices
│   ├── alert-types.ts                       ← re-exports domain/contract/alert-types.ts
│   ├── events.ts                            ← re-exports domain/contract/events.ts (N24)
│   └── index.ts
│
├── domain/                                  ← RING 1: pure; no I/O, no framework
│   ├── catalogue/
│   │   ├── alert-catalogue.ts               ← THE table: class, audience, channels, lane, staleness, mutable,
│   │   │                                      what to do on an unknown outcome (N1) ①
│   │   ├── event-triggers.ts                ← event type → alert types, due time, source key, subject IDs ①
│   │   ├── audience.ts                      ← every parent | owner | child | user | staff | held address ①
│   │   ├── channel-plan.ts                  ← channels − mutes (N7, N9)
│   │   └── *.test.ts                        ← every row and every combination, as tables
│   ├── notices/
│   │   ├── notice.ts                        ← Waiting → Planned | Dropped ①
│   │   ├── source-key.ts                    ← event ID + type; noticeId + type; or week + account + brand ①
│   │   └── *.test.ts
│   ├── deliveries/
│   │   ├── delivery.ts                      ← the state machine, claim and lease ①
│   │   ├── send-outcome.ts                  ← accepted | tryAgain | refused | addressGone | unknown ①
│   │   ├── retry-policy.ts                  ← per lane: delays, attempts, stop when stale ①
│   │   ├── unknown-outcome-rule.ts          ← send again, or wait for feedback (N6) ①
│   │   ├── acceptance-rule.ts               ← merges the worker's outcome and the provider's report (N22) ①
│   │   ├── drop-reason.ts ①
│   │   └── *.test.ts
│   ├── preferences/notification-preferences.ts
│   ├── push/push-registration.ts            ← tied to a sign-in or linked device (N13, N14)
│   ├── email-addresses/
│   │   ├── blocked-address.ts ①
│   │   └── feedback-rule.ts                 ← permanent bounce blocks all; complaint leaves essential ①
│   ├── notification-settings.ts             ← every decided default, in one place ①
│   └── contract/
│       ├── alert-types.ts                   ← the published keys, defined once ①
│       └── events.ts                        ← FeeChangeNoticeOutcome, the only published event (N24)
│
├── application/                             ← RING 2: use cases, content, queries, ports
│   ├── deps.ts                              ← NotificationsAdapters: every port, in one type ①
│   ├── notifications-application.ts         ← createNotificationsApplication(adapters): binds the use cases and
│   │                                          returns one object per kind of caller ①
│   ├── use-cases/
│   │   ├── noticing/
│   │   │   ├── record-notice.ts             ← one row per catalogue match; nothing else ①
│   │   │   ├── plan-due-notices.ts          ← recipients × channels, one transaction per notice ①
│   │   │   └── start-weekly-digest.ts
│   │   ├── sending/
│   │   │   ├── send-due-deliveries.ts       ← claim → check → load → render → send → record ①
│   │   │   ├── still-worth-sending.ts       ← the ordered check, each reason a DropReason ①
│   │   │   ├── resolve-unconfirmed.ts ①
│   │   │   └── receive-email-feedback.ts, record-email-feedback.ts ①
│   │   ├── parents/set-mute.ts, mute-from-email.ts
│   │   ├── devices/register-push.ts, unregister-push.ts, remove-push-for-device.ts
│   │   ├── staff/send-again.ts, unblock-address.ts
│   │   ├── erasure/erase-notification-data.ts, erase-user-notifications.ts
│   │   └── housekeeping/purge-old-records.ts ①
│   ├── content/                             ← ONE LOADER PER FAMILY: { send: true, content } | { send: false }
│   │   ├── content-loader.ts                ← the shape every loader has; the map type → loader is complete
│   │   │                                      by type, so a missing one doesn't compile ①
│   │   ├── held-delivery-content.ts         ← Identity's takeDelivery / finishDelivery ①
│   │   ├── deletion-content.ts              ← same address, two emails; in order; finishes only after the last (N18, N26)
│   │   ├── invitation-content.ts, billing-content.ts
│   │   ├── session-content.ts, assessment-content.ts, digest-content.ts
│   │   └── staff-content.ts                 ← IDs and back-office links only
│   ├── queries/get-preferences.ts, delivery-history.ts, failed-essentials.ts
│   └── ports/
│       ├── email-sender.ts, email-feedback.ts, message-renderer.ts ①
│       ├── push-sender.ts
│       ├── identity-reads.ts ①, account-reads.ts, prep-reads.ts, billing-reads.ts
│       ├── address-hasher.ts ①, unsubscribe-tokens.ts
│       ├── repositories.ts ①
│       └── index.ts
│
├── adapters/                                ← RING 3
│   ├── create-notifications-adapters.ts     ← builds ALL real adapters ①
│   ├── notifications-secrets.ts             ← reads and checks secrets; never prints a value ①
│   ├── notifications-senders.ts             ← per brand: sender address, web address, push project ①
│   ├── inbound/
│   │   ├── event-handlers/                  ← every event in event-triggers.ts → RecordNotice ①;
│   │   │                                      DeviceRevoked, LinkedDeviceDeleted, AccountErasureDue, UserErased
│   │   ├── loops/                           ← plan-loop, one send loop per lane ①
│   │   └── jobs/                            ← feedback ①, unconfirmed ①, purge ①, digest
│   └── outbound/
│       ├── email-sender/                    ← THE ONLY FOLDER THAT IMPORTS the SES library ①
│       ├── email-feedback/                  ← SNS signature, our topics only; SES events → Feedback ①
│       ├── push-sender/                     ← THE ONLY FOLDER THAT IMPORTS the FCM library
│       ├── message-renderer/                ← calls @slaag/notification-templates ①
│       ├── crypto/                          ← keyed address hash ①, unsubscribe tokens
│       ├── reads/                           ← thin adapters over identity.forNotifications ① and later Account,
│       │                                      Prep, Billing; an unconfigured read throws, never guesses
│       ├── drizzle-repositories/            ← claims with row locks that skip locked rows ①
│       └── fakes/                           ← in-memory versions of every port, same contract suites ①
│
└── test-support/                            ← builders and flows for tests
```

### Who imports whom

- `domain/` imports only itself and `shared/kernel/`.
- `application/` imports `domain/`, its own `ports/`, and other contexts' **types** from their public entry (`@slaag/core/identity`).
- `adapters/` implements ports and calls use cases handed in by the composition root.

### Composition

Notifications reads other contexts and nobody calls it, so there is no loop to break: build it **last**.

```ts
// apps/worker/src/composition.ts (proposed)
const notifications = createNotificationsApplication(
  createNotificationsAdapters({
    db,
    secrets: readNotificationsSecrets(env),
    senders: readNotificationsSenders(env),
    identity: identity.forNotifications,
    // account, prep, billing: each context's own object for Notifications, once it exists
  }),
);
```

Each app hands out only the object that part needs: web server functions get `forParentScreens`, mobile routes `forDevices`, the two public routes `forEmailLinks`, the back office `forBackOffice`, the worker `forWorker`.

**Before Account, Prep and Billing exist,** their reads are not configured and throw. Only the alert types whose reads are configured are registered with the relay, so step 1 can go live alone and no notice waits for a context that isn't there.

### Sending, step by step

`send-due-deliveries.ts` is the heart of the module. Three short transactions with the slow work between them (N23):

```
tx 1   claim as many due rows as the lane has free slots: Pending → Preparing, lease until now + 60 s
       ─ no transaction ─
       still worth sending?  → no: Dropped(reason)
       load content          → { send: false }: Dropped · a read failed: Pending, with a growing pause until stale
       render
tx 2   still my lease, and no known acceptance? → Dispatching, lease renewed to now + 60 s; otherwise stop
       ─ no transaction ─
       at least 20 s left? (own steady clock) → send, 15 s at most → SendOutcome; otherwise don't send
tx 3   record the outcome, only if this worker still holds the lease;
       a report that arrived meanwhile wins (accepted-or-not is one shared rule, N22)
       after commit: finishDelivery(…) for addresses Identity holds
```

- Every claimed row starts at once, so none waits its lease away in a queue inside the worker.
- **A crash before tx 2** leaves Preparing: nothing was sent → Pending.
- **A crash after tx 2** leaves Dispatching. If a report says it was accepted → Sent, and `finishDelivery` runs. Otherwise → Unconfirmed → the rule for that alert type.
- **What remains:** a worker frozen between its last clock check and the send. Accepted (N23).
- **A crash after tx 3** but before `finishDelivery`: `purge-old-records` repeats it for finished deliveries, and Identity deletes expired ones itself.
- Each lane has its own loop and its own limit on sends at once, and stops claiming while its provider's circuit breaker is open.
- **Order within the push lane** (N30): five-minute alerts first, then by due time.
- **Measured** (N30): time from the event reaching the server to provider acceptance, per channel and alert type; the oldest due delivery per lane; a heartbeat from each loop, separate from pg-boss's health. Monitoring raises the alarm, never Notifications itself (N20).

## `packages/notification-templates/`

```
notification-templates/
├── package.json                             ← depends on @slaag/i18n and @slaag/brands; React and React Email
│                                              live here and nowhere in packages/core
├── src/
│   ├── index.ts                             ← renderEmail(type, content, { brand, language }) → subject, html, text
│   │                                          renderPush(type, content, { brand, language }) → title, body
│   ├── content-types.ts                     ← what each template needs; loaders in core return these shapes
│   ├── email/
│   │   ├── layout.tsx                       ← logo, footer, settings link; brand-neutral version for staff
│   │   ├── parts/                           ← button, notice box, figure row: the only styled pieces
│   │   ├── sign-in/                         ← verify, already registered, use Google, reset, staff invitations ①
│   │   ├── account/, billing/, prep/, digest/, staff/
│   │   └── *.test.tsx
│   └── push/push-texts.ts                   ← title and body per type; length limits checked by a test
└── gallery/                                 ← every template with sample content, in every language: the kitchen
                                               sink for email (`pnpm --filter @slaag/notification-templates gallery`)
```

- **Colours and sizes** come from `packages/brands/dist/slaag.email.ts`, generated from `slaag.json`, because mail programs don't support CSS variables. The lint rules against raw hex and `px` cover this package too.
- **Texts** come only from `packages/i18n/messages`. Same rules as the apps: both languages, no hard-coded text, no pronoun for Snippie. `tools/i18n-check` is extended to it.
- **Links** carry any token after `#`, and pages act only on a button press (as Identity's do). The one exception is the one-click unsubscribe address in the digest's headers, which no person opens (N32).

## `packages/db/src/schema/notifications/`

Schema **`notifications`**, fully relational, in the next migration (0013) with a role `slaag_notifications`, like `packages/db/migrations/0011_identity_roles.sql`. The role reads and writes its own schema and nothing else: in step 1 it publishes no events, so it gets no rights on the outbox; step 2 adds the right to insert there, for `FeeChangeNoticeOutcome` (N24). `packages/db/drizzle.config.ts` gains the schema.

```
notifications/
├── notices.ts               ← notices: alert_type, source_key UNIQUE (billing: noticeId + type, N25), brand_id (null: staff), account_id (null: staff,
│                              sign-in and deletion emails), subject IDs in named columns, language where the event
│                              gives it, data for billing figures (amount in cents, date), due_at, deadline (payment problem only, N24), stale_after, state ①
├── deliveries.ts            ← deliveries: notice_id, recipient_kind + recipient_ref (user | heldDelivery |
│                              invitation), channel, push_registration_id, lane, state, attempts, next_attempt_at,
│                              lease_until, lease_token, drop_reason, sent_at, accepted_at + accepted_attempt,
│                              not_delivered_at + reason (separate facts, N22) ①
│                              UNIQUE NULLS NOT DISTINCT (notice_id, recipient_kind, recipient_ref, channel,
│                              push_registration_id)
│                              partial index (lane, next_attempt_at) WHERE state = 'pending'
├── planning-omissions.ts    ← notice_id, user_id (null: nobody to tell), channel, reason; no text, address or name;
│                              kept as long as the notice (N34) ①
├── staff-actions.ts         ← delivery_id or user_id, action (sendAgain | unblockAddress), staff_user_id, reason, at,
│                              outcome; kept 12 months (N34)
├── deleted-accounts.ts      ← account_id, brand_id, deleted_at; nothing else; kept 90 days (N27)
├── muted-alerts.ts          ← user_id, brand_id, alert_type, channel; a row means muted
├── push-registrations.ts    ← user_id, brand_id, installation_id, token, via sign_in | linked_device + its ID,
│                              notifications_allowed, refreshed_at; UNIQUE (installation_id, user_id, brand_id)
├── blocked-addresses.ts     ← address_hash, reason, since, last_reported_at (removed 12 months later) ①
├── email-feedback.ts        ← inbox: report_id UNIQUE (the report's own ID, not the email's), delivery_id, kind,
│                              reason, occurred_at, address_hash (permanent bounce or complaint only), processed_at;
│                              kept 30 days; never the original report (N21) ①
└── index.ts
```

There is no column for an email address, a name, a link or a message text.

## Apps

```
web/src/
├── routes/api/email-feedback.ts             ← SNS → forEmailLinks.receiveFeedback ①
├── routes/api/email/unsubscribe.ts          ← the mail program's one-click POST; token in the address, removed from logs;
│                                              GET changes nothing (N32)
├── routes/…/kennisgewings.tsx               ← settings screen and unsubscribe page (@slaag/ui only)
├── routes/api/mobile/v1/notifications/      ← preferences, register, unregister (bearer only)
└── server/notifications/*.functions.ts

backoffice/src/server/notifications/support.functions.ts

worker/src/
├── composition.ts                           ← adds notifications, built last ①
├── main.ts                                  ← merges its handlers into the one relay; starts its loops and stops
│                                              them on SIGTERM, letting sends in progress finish ①
└── notifications/register.ts ①
```

`packages/contracts/src/notifications/` holds `preferences.ts` and `push-registration.ts`. The Android client itself (receiving push, one Android notification channel per alert type, asking permission) comes with the first app module.

### Settings

| Variable | What it is |
|---|---|
| `NOTIFICATIONS_SENDERS` | JSON: each brand's sender address, reply address and web address, and the staff sender. From here until brand records exist, as `IDENTITY_SITES` |
| `NOTIFICATIONS_HASH_KEY` | 32 bytes, base64. Hashes blocked addresses and signs unsubscribe links |
| `NOTIFICATIONS_FEEDBACK_TOPICS` | The SNS topics whose messages are accepted |
| SES and FCM credentials | Runtime secrets; FCM one per brand |
| `NOTIFICATIONS_EMAIL_MODE` | `send`, or `log` for development: prints type and recipient ID, **never** the link or address |

## Enforcing the boundaries in CI

Added to `.dependency-cruiser.cjs` with the first code, plus fixtures in `tools/boundary-check/`:

| Rule | Must fail in the fixtures |
|---|---|
| Ring rules for `packages/core/src/notifications/` | Domain importing a port |
| `shared/` and `usage-limits/` import no context: add Notifications to the list | Shared code importing Notifications |
| Outside the context, only `index.ts`, `server.ts`, `worker.ts` and the fakes entry | A route importing a private file |
| No context imports Notifications at all | Identity importing `@slaag/core/notifications` |
| `/server` only in composition roots, `/worker` only in `apps/worker` | A route importing `/server` |
| SES, SNS and FCM libraries only in their folders | A use case importing the SES library |
| `react`, `@react-email/*` nowhere in `packages/core` | A loader importing React |

## Tests that matter most

| Test | Proves |
|---|---|
| Catalogue table test: every type × audience × (app, no app) × mutes | The right people, one email at most, and no email for the prep session reminder (AC-O2, O7, O8) |
| Every alert type has a trigger, a loader, a template and texts in both languages | AC-X1, X6 |
| Same event delivered twice; two planners at once (PostgreSQL) | One notice, one set of deliveries |
| Two workers, one lane, 500 rows (PostgreSQL) | Each sent once |
| Crash before tx 2, after the send, after recording | Preparing goes back to Pending; Dispatching follows the unknown-outcome rule, per type (N23) |
| A loader paused past the lease; another worker takes over; the first resumes | The first makes no provider call (N23) |
| Identity unavailable until a verification email is stale | Growing pauses, never sent, listed for staff |
| The report arrives before the send returns, then the worker dies before tx 3 | One provider call, Sent, Identity's copy cleaned up (N22) |
| The report arrives after the billing wait ended | Failed → Sent; a staff resend is refused (N22) |
| A payment failure found 23 hours late | The deadline is still one day after the failure; sent late → listed for staff as missed (N24) |
| A fee change email that is accepted, dropped, unconfirmed, or bounces after acceptance | One `FeeChangeNoticeOutcome` per change of outcome, in the same transaction as the delivery (N24) |
| Billing notice with a timeout: feedback arrives, or doesn't | Never an automatic second email (AC-A15) |
| Two billing events with different IDs for one failure episode; then a new episode | One email; the new episode gets its own (N25) |
| The payment succeeds while the overdue email waits | Dropped (N25) |
| Staff resend: outcome unknown, or already accepted | Allowed with warning and reason, recorded; refused (N25, N22) |
| Prep session done, moved or account suspended before the reminder | Dropped with the right reason (AC-O3) |
| Sibling unlinked on a shared phone | Only that child's push stops |
| Reset link replaced by a newer one while the first is retried | Only the newest link is sent (I63) |
| Search of every table, the outbox and the logs for the address and link | Nothing stored in plain text, with no exceptions |
| The same report twice, then a bounce for the same email after the User changed address; the same with a complaint | One effect per report; only the address that bounced is blocked; essential email still goes out after a complaint (N21) |
| Deletion finishes before the first email runs; the two events arrive in reverse order; a crash during clean-up | First, then last, or only the last; never "being deleted" after "deleted"; the address goes only after the last (N26) |
| A deletion step stuck past day 7, and past day 30 | The last email still goes out; after day 30 it is recorded as not sendable and the address is gone (N26) |
| Digest started twice across a year boundary; one account, two brands, different access, a mute in one | One email per parent and brand, no mixed figures (N28) |
| A prep session at 17:59 and one at 18:01 on Sunday | This week's digest; next week's (N28) |
| The push payload as sent; the text on a locked phone | Visible text and a reference only; hidden (N29) |
| Tap after removal from the account, in child mode, signed out, suspended | As the table in NOTIFICATIONS-CONTEXT.md 9.1a; no result shown without access (N29) |
| Load test: 9,000 reminders over 90 s, with test edits, completions, sign-in emails and the digest | 99% of five-minute alerts accepted within 5 min, per channel; sign-in emails not delayed (N30) |
| A sending loop stops while pg-boss is healthy | The alarm goes off (N30) |
| A prep session moves from 16:00 to 17:00 and back | One reminder at 16:00 (N31) |
| Each row of NOTIFICATIONS-CONTEXT.md 9.2a, against Prep's fake now and the real Prep later | As the table |
| Unsubscribe: a scanner opens either link; the one-click POST twice; a forwarded link; the logs searched for the token | Nothing changes; muted once; only that User's digest email in that brand; not found (N32) |
| The owner changes, a curator leaves, a parent stays without billing rights, all while a message waits | To the new owner; dropped; no billing email (N33) |
| Siblings on one phone: token renewed, then a late refusal for the old one; then one is unlinked | Both keep getting pushes; only the unlinked one stops (N33) |
| Support asks why: a muted channel; no phone; no usable address | The history shows each reason, without text, address or link (N34) |
| A verification email bounces; the address is unblocked; the parent asks for a new link | Listed for staff; the action is recorded; the new email goes out (N34) |
| A payment email dropped because the payment succeeded | In the history, not on the staff list (N34) |
| Account deleted, then a late Prep event or a replayed invitation; the erasure racing the planner; the erasure repeated | Nothing is created or sent, except the two deletion emails (N27) |
| A parent of two accounts in one brand, also in a second brand; one account is deleted | Their mutes, phones and the other account's deliveries stay, in both brands (N27) |
| Contract suite per port, fake and real (provider sandbox) | TESTING.md › Adapter contract tests |

## Early build checks

Facts the design depends on that only the real services can confirm. Check these before writing step 1:

1. **SES has no "send once" key**, so N6 is needed. If it has one, billing notices can use it and skip the wait.
2. **SES feedback carries our delivery ID** back on send, delivery, bounce and complaint events, and how long it takes.
3. **SES production access and the sending rate** Slaag gets. Request early: it is on the critical path (TECH-STACK › *Transactional email*).
4. **React Email renders outside a web app**, in the worker, with Paraglide messages and both languages in one process.
5. Before step 3: **FCM's tag replaces a repeat** on a real phone, and a low-memory phone still shows the push after the app is killed.

## First build step: the vertical slice

Step 1, end to end on real PostgreSQL, with the fake email sender and then SES's sandbox:

1. A parent signs up through the real Identity context → `EmailVerificationRequested` → the relay → Notice → Delivery → email. The test opens the link **from the email** and the address is verified. This replaces the stand-in Identity's own tests use.
2. "Forgot password" twice in a row: only the newest link arrives.
3. A staff invitation in the brand-neutral layout; `bootstrap-admin` no longer needs `--print-link`.
4. Failure injection: the provider down for ten minutes; a worker killed in each gap of [Sending, step by step](#sending-step-by-step); a bounce.

Done when a new parent can sign up on a deployed environment without anyone reading a link from a console.
