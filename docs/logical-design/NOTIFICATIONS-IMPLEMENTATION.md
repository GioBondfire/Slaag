# Notifications: implementation notes

What is built, how to run it, and the decisions made where the design was silent. Each decision that needs a second look says **Review**.

Sources of truth: [NOTIFICATIONS-CONTEXT.md](NOTIFICATIONS-CONTEXT.md) (N1–N34) and [NOTIFICATIONS-MODULE-STRUCTURE.md](NOTIFICATIONS-MODULE-STRUCTURE.md).

## Where it stands

- **Works end to end on PostgreSQL:** a parent signs up, gets the email and verifies the address with the link in it. Password resets, the first administrator's invitation and Content's two staff alerts go the same way.
- **Never tried with the real services.** Nothing has been sent through Amazon SES or Firebase. The formats of SES's reports and SNS's signatures were checked against Amazon's documentation on 2026-12-27.
- **Built but switched off:** every alert that needs Account, Billing or Prep. Their logic is tested against stand-ins only.

| Build step ([order](NOTIFICATIONS-CONTEXT.md#12-build-order)) | State |
|---|---|
| 1. Sign-in emails | Done, apart from a real SES account |
| 2. Billing, invitations, deletion | Logic, templates and tests done. Billing emails are **off** until Account and Billing exist, invitations until Account does. Deletion emails are **on**, because they need only Identity, but none go out until Account can start a deletion |
| 3. Push and Prep alerts | Logic, texts, Firebase sender and phone registration done. **Off** until Prep, Account, Billing and the Android app exist |
| 4. Staff alerts | Content's `SourcePipelinePaused` and `QuestionHeld` work. `UsageLimitReached` and `ContentBudgetReached` are handled, but **nothing publishes them yet** |
| 5. Weekly digest | Logic, template and unsubscribe done. **Off** until Prep, Account and Billing exist |

An alert type turns itself on when every context it reads is passed to `createNotificationsAdapters`. `ALERT_CATALOGUE` lists what each one reads.

## How to run

```bash
pnpm -s --filter @slaag/worker notifications-secrets
```

This prints a new `NOTIFICATIONS_HASH_KEY`. Migrate the database as for [Identity](IDENTITY-BUILD.md#how-to-run), set the variables below, then start the worker:

```bash
pnpm --filter @slaag/worker start
```

To see every email and push text in both languages, build the gallery and open `packages/notification-templates/dist/gallery/index.html`:

```bash
pnpm --filter @slaag/notification-templates gallery
```

`pnpm check` runs what needs no database. `DATABASE_URL=… pnpm test:db` runs the rest and **empties the tables**: throwaway databases only.

### Settings

| Variable | Needed by | What it is |
|---|---|---|
| `NOTIFICATIONS_HASH_KEY` | web, back office, worker | 32 bytes, base64, **the same everywhere**. Hashes blocked addresses and signs unsubscribe links. Changing it breaks every old unsubscribe link and forgets which addresses are blocked |
| `NOTIFICATIONS_FEEDBACK_TOPICS` | web; worker when sending | SNS topic ARNs, comma-separated. Empty: every report is refused |
| `NOTIFICATIONS_SENDERS` | worker | JSON: `{"brands":{"slaag":{"from":"Slaag <…>","replyTo":"…","origin":"https://…"}},"staff":{"from":"…","origin":"https://…"}}`. `replyTo` is optional. Lives here until brand records exist |
| `NOTIFICATIONS_EMAIL_MODE` | worker | `send`, or `log` for development: prints that an email would go out, never its address or link |
| `NOTIFICATIONS_SES_REGION`, `NOTIFICATIONS_SES_CONFIGURATION_SET` | worker, for `send` | SES in an EU region |
| `NOTIFICATIONS_FIREBASE_ACCOUNTS` | worker, for push | JSON: a service account per brand |
| `NOTIFICATIONS_SWITCHED_OFF` | worker | Alert types to stop, comma-separated |

A missing or malformed value stops the app. The message names the variable, never its value.

**In `log` mode no link is shown anywhere.** For the first administrator use `bootstrap-admin … --print-link`.

### Setting up SES

1. Verify the sending domain of each brand, and of staff.
2. Create a configuration set that publishes send, delivery, bounce, complaint and reject events to an SNS topic.
3. Subscribe `https://<site>/api/email-feedback` to the topic. The app confirms the subscription itself. **Raw message delivery must stay off**, or the signature is lost and every report is refused.
4. Turn off SES's open and click tracking. Click tracking would send links with their tokens through Amazon.

## Where things are

| What | Where |
|---|---|
| Rules, catalogue and timings | `packages/core/src/notifications/domain` (`notification-settings.ts` holds every number) |
| Use cases | `packages/core/src/notifications/application` |
| What other code may use | `packages/core/src/notifications/public` |
| PostgreSQL, SES, SNS, Firebase | `packages/core/src/notifications/adapters` |
| Email and push templates | `packages/notification-templates` |
| Texts | `packages/i18n/messages`, keys `notif_*` |
| Tables | `packages/db/src/schema/notifications`, migrations 0013 and 0014 |
| Loops, jobs and event handlers | `apps/worker/src/notifications` |
| Bounce reports, unsubscribe, mobile API, preferences | `apps/web/src/server/notifications` |
| Support functions for staff | `apps/backoffice/src/server/notifications` |

## Changes in Identity

**A bug fixed: a parent who signed up on Android could not verify their address.** The link in the email always opens the web page, but the token was signed for the Android app only, so the page refused it. Links are now signed for the brand's web site. Another brand's site still refuses them, and a test covers both.

Other changes:

- The last deletion email is kept for 30 days instead of 7 (N26).
- Identity now answers four more questions: a User's proven address, their unproven one, whether a phone's sign-in is still live, and which active staff hold a permission.

## Decisions to know about

### Sending

- **The address is looked up just before sending**, never when the message is planned. It is not stored. A missing or blocked address gives a dropped delivery with its reason.
- **An acceptance always counts,** even if the worker's claim ran out while SES was answering. Ignoring it would send the email twice.
- **SES's own retries are off.** They would hide an email that went out twice. The retry schedule is ours.
- **An unclear server error counts as "unknown", not as "failed".** The email may have been taken. Only 503 and plain refusals are tried again.
- **After five failures within a minute** the sender pauses for a minute, then tries one message.
- **If the account's owner changes while a billing email waits,** the old delivery is dropped and the new owner gets one. If the first may already have gone out, a person decides.
- **Switched-off messages are dropped, not kept.** Essential ones appear on the staff list of failures. **Review:** switching off a sign-in email locks people out.

### Bounces and complaints

- **SNS signatures are checked with our own small piece of code**, not a library. It accepts only our topics, and fetches certificates only from SNS in the topic's own region.
- **A `not-spam` report is ignored.** It takes back a wrong spam mark, so it must not block the address.
- Only the address that bounced is blocked, stored as a hash.

### Unsubscribe

- **One signed token serves both links:** the mail program's one-click button and the page. It works for one parent, one brand and the digest only.
- **The token never expires.** An old digest must still be able to stop the next one. **Review.**
- Opening a link changes nothing. Only a POST does.

### Phones

- A push token belongs to the installation, not to a person. Siblings on one phone share it, and a renewed token counts for all of them.
- Blocked notifications count as "no phone".

### Staff

- **A resend needs a reason** of 5 to 500 characters, without an email address. Refused attempts are recorded too.
- **Sign-in emails can't be resent by staff.** The person asks for a new link.
- Staff emails are in Afrikaans, because staff have no saved language. They use a plain layout without a brand.

### Keeping and deleting

- Records go after 90 days, billing emails after a year. A waiting message is never purged.
- **Erasing an account or a person also deletes the staff actions about their messages. Review:** this shortens the audit trail.
- Notifications reads an extra field, `membersLeavingBrand`, on `AccountErasureDue`. **Account must publish it.**

### Templates

- **Emails are data, laid out by one component.** The plain-text version comes from the same data.
- **Texts are read straight from the message files**, not through Paraglide. The worker needs both languages at once. A missing placeholder stops the send.
- `@react-email/components` is deprecated, so only `@react-email/render` is used.
- No remote images, so opening an email tells nobody anything.
- Colours come from the brand file, through a new build output, `packages/brands/dist/slaag.email.ts`.
- **All texts are drafts. Review: the Afrikaans needs a native reader before launch.**

### Monitoring

- The worker prints a `notification.health` line each minute: how long each loop has been silent and how old the oldest waiting message is per lane. **Review: nothing turns this into an alarm yet (N30).**
- Errors are logged by name only, because their text can hold an address.

## Left to do

### Before parents can sign up on a deployed site

1. **An SES account with production access.** Request it early. Then check that our delivery ID comes back in every report, and how fast.
2. **Web screens for sign-up and verification** (Identity's list). The links in the emails open pages that don't exist yet.
3. **Alarms** on the health line.

### Later

1. The parent's notification settings page, and the `/unsubscribe` page that the digest links to. The server side of both is done.
2. Back-office screens for message history, failures, resending and unblocking. The server side is done.
3. The page that opens when a push is tapped (`/open/…`), with the table in 9.1a.
4. The Android app: registering, showing and replacing pushes. Check on a real phone.
5. Prep, Account and Billing behind their ports. Run each port's tests against the real one.
6. `UsageLimitReached` and `ContentBudgetReached`, to be published by their contexts.
7. The load test (N30), then tuning `laneLimits`. The database pool must be large enough for all lanes at once.
