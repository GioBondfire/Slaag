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
4. **Give SNS longer to retry.** By default it tries only 3 more times, about 20 seconds apart, so a site that is down for a few minutes loses reports. Set this delivery policy on the subscription. It retries for just under an hour, the most Amazon allows:

   ```json
   {"healthyRetryPolicy": {"numRetries": 31, "numNoDelayRetries": 0, "minDelayTarget": 20, "numMinDelayRetries": 3, "maxDelayTarget": 120, "numMaxDelayRetries": 26, "backoffFunction": "linear"}}
   ```
5. **Add a dead-letter queue** to the subscription, for reports SNS gives up on: a standard SQS queue in the same account and region, which lets SNS from our topic send to it. Keep messages for 14 days. They contain email addresses, so only administrators may read the queue. Alarm when it isn't empty.
   - **Refused reports (403) land here at once,** because SNS retries only 429 and 5xx answers. A wrong `NOTIFICATIONS_FEEDBACK_TOPICS` shows up this way.
   - **Not checked yet:** whether a queued report can be posted to `/api/email-feedback` again unchanged. Try it during setup. Repeating a report is harmless.
6. Turn off SES's open and click tracking. Click tracking would send links with their tokens through Amazon.

## Where things are

| What | Where |
|---|---|
| Rules, catalogue and timings | `packages/core/src/notifications/domain` (`notification-settings.ts` holds every number) |
| Use cases | `packages/core/src/notifications/application` |
| What other code may use | `packages/core/src/notifications/public` |
| PostgreSQL, SES, SNS, Firebase | `packages/core/src/notifications/adapters` |
| Email and push templates | `packages/notification-templates` |
| Texts | `packages/i18n/messages`, keys `notif_*` |
| Tables | `packages/db/src/schema/notifications`, migrations 0013 to 0015 |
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
- **If the account's owner changes while a billing email waits,** the old delivery is dropped and the new owner gets one. An owner who gets the account back gets their own delivery back. If the first may already have gone out, or the account has no owner, the delivery fails: staff see it and Billing hears that nobody was told.
- **Staleness is checked again just before sending,** because the checks and the rendering take time too.
- **Switched-off messages are dropped, not kept.** Essential ones appear on the staff list of failures. **Review:** switching off a sign-in email locks people out.

### Bounces and complaints

- **SNS signatures are checked with our own small piece of code**, not a library. It accepts only our topics, and fetches certificates only from SNS in the topic's own region.
- **A `not-spam` report is ignored.** It takes back a wrong spam mark, so it must not block the address.
- Only the address that bounced is blocked, stored as a hash. Reports about one address give the same result in any order.

### Unsubscribe

- **One signed token serves both links:** the mail program's one-click button and the page. It works for one parent, one brand and the digest only.
- **The token never expires.** An old digest must still be able to stop the next one. **Review.**
- Opening a link changes nothing. Only a POST does.
- **A link that outlives its User stores nothing,** but gives the same answer. This asks Account and Identity, so while one of them is down, unsubscribing fails and can be tried again.

### Phones

- A push token belongs to the installation in one brand, not to a person. Siblings on one phone share it.
- **A renewed token counts for the siblings only if the app also sends the old one** (`previousToken`). The installation ID is not proof: with that alone, anyone who learned it could receive another User's pushes. Without the old token, a sibling keeps the old registration until they open the app themselves.
- Blocked notifications count as "no phone".

### Staff

- **A resend needs a reason** of 5 to 500 characters, without an email address. Refused attempts are recorded too.
- **Sign-in emails can't be resent by staff.** The person asks for a new link.
- Staff emails are in Afrikaans, because staff have no saved language. They use a plain layout without a brand.

### Keeping and deleting

- Records go after 90 days, billing emails after a year. A waiting message is never purged.
- **Erasing an account or a person also deletes the staff actions about their messages. Review:** this shortens the audit trail.
- Notifications reads an extra field, `membersLeavingBrand`, on `AccountErasureDue`. **Account must publish it,** after its own change is committed.
- **The ID of a User who was erased or left a brand is kept for about a day,** in `departures`. It stops an unsubscribe request already under way from bringing their settings back. **Review:** at most two days, because the purge runs daily.
- **Small gap left:** a parent who changes a setting or registers a phone in the very moment they are removed can still leave that row behind. The review covered only the email link, which works without signing in. Unused phone registrations go after 90 days; a mute stays.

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

## After the development review

[NOTIFICATIONS-DEV-REVIEW.md](NOTIFICATIONS-DEV-REVIEW.md) made five findings. **All five were right and are fixed**, each with the regression test it asked for. Undoing each fix makes its test fail.

| Finding | What changed |
|---|---|
| 1. Reports applied at the same moment can weaken a block (N21) | PostgreSQL merges the reason and dates in one statement. Tested with both commit orders and both report orders |
| 2. A message can go stale while it is prepared | Checked again under the lock, before it is marked as going out. **Also:** once more right after marking, in case the database was slow |
| 3. An owner who gets the account back loses the billing email (N24, N33) | Their own earlier delivery is reopened. If nobody can take over, the delivery fails visibly and Billing is told. **Also:** the same now holds when the account has no owner at all |
| 4. A token renewal crosses brands (N33) | Limited to one brand, and to registrations that hold the old or new token. This adds `previousToken` to the mobile API |
| 5. An old digest link brings back erased settings (N27, N32) | It asks whether the User still exists and is still a parent in the brand. A short-lived mark covers a removal that happens in between |

Finding 5 needs one new read from Account: `isParentInBrand(userId, brandId)`.

## Left to do

### Before parents can sign up on a deployed site

1. **An SES account with production access.** Request it early. Then check that our delivery ID comes back in every report, and how fast.
2. **Web screens for sign-up and verification** (Identity's list). The links in the emails open pages that don't exist yet.
3. **Alarms** on the health line and on the dead-letter queue of the email reports.

### Later

1. The parent's notification settings page, and the `/unsubscribe` page that the digest links to. The server side of both is done.
2. Back-office screens for message history, failures, resending and unblocking. The server side is done.
3. The page that opens when a push is tapped (`/open/…`), with the table in 9.1a.
4. The Android app: registering, showing and replacing pushes. It must keep the last token it registered and send it as `previousToken` after a change. Check on a real phone.
5. Prep, Account and Billing behind their ports. Run each port's tests against the real one.
6. `UsageLimitReached` and `ContentBudgetReached`, to be published by their contexts.
7. The load test (N30), then tuning `laneLimits`. The database pool must be large enough for all lanes at once.
