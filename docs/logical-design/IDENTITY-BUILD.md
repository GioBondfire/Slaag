# Identity: build notes

What was built for the Identity & Access context, the decisions made while building it, and what the tests showed. It is based on [IDENTITY-CONTEXT.md](IDENTITY-CONTEXT.md) (decisions I1–I67) and [IDENTITY-MODULE-STRUCTURE.md](IDENTITY-MODULE-STRUCTURE.md). Where the design left something open or could not be followed exactly, the choice is below with its reason and **what to review**.

Built December 2026.

## In short

- Identity's rules, storage, sign-in and background jobs are built, and run against real Better Auth and PostgreSQL.
- Staff can sign in to the back office. The development sign-in (`STAFF_AUTH_DEV`) is gone.
- The web app has Identity's server side and the browser logic for child mode, but **no screens** beyond a placeholder. Android has a published contract but **no app code**.
- **Not ready for families yet:** there is no email account to send from yet ([Notifications](NOTIFICATIONS-IMPLEMENTATION.md) is built), nobody belongs to an account (Account), and access can't be checked (Billing). Until those exist, parents have no membership and child sign-ins answer "unavailable", which keeps everything on the device.
- **Needs a real check by the owner:** Google sign-in was tested only against a stand-in for Google. See [Google](#google-check-with-a-real-client).

## Status

| Area | State |
|---|---|
| Domain, use cases, public interfaces (`packages/core/src/identity`) | Done |
| Usage limits: fixed windows, blocks, reserve and refund (`packages/core/src/usage-limits`) | Done |
| Database: `identity` schema, migrations 0010–0012 | Done; a fresh install and an upgrade from 0009 give the same structure |
| Sign-in through Better Auth: email and password, Google, verification, reset | Done; Google against a stand-in only |
| Encryption, hashing, signed tokens, key rotation | Done |
| Contracts and `openapi.json` for Android | Done; the test suite fails when the committed file is out of date |
| Web app: sign-in routes, Android routes, server functions, request context | Done |
| Web app: child-mode browser logic (`apps/web/src/client/child-mode`) | Done, but no screen uses it. Its rules have tests; the key store and the hand-over across tabs were checked once by hand in Chromium, and have no automated browser test |
| Web app: screens for sign-up, verify, reset, linking and child mode | **Left**: need design |
| Back office: sign-in, set password, sign out, permission on every request | Done; checked in Chromium |
| Back office: staff management and support lookup | Server functions only; screens **left** |
| Worker: hourly clean-up, daily signing-key check, handlers for Account's events | Done |
| Android: Kotlin client, Keystore signing | **Left**: starts with the first Android app module |
| Account, Billing, Prep | **Stand-ins** (see [What used stand-ins](#what-used-stand-ins)) |

## How to run

Create a set of development secrets. The file is ignored by git:

```bash
pnpm -s --filter @slaag/worker identity-secrets > .env.identity
```

Add the sites to the same file:

```bash
echo "IDENTITY_SITES='{\"brands\":{\"slaag\":{\"origin\":\"http://localhost:3000\"}},\"backOffice\":{\"origin\":\"http://localhost:3001\"}}'" >> .env.identity
```

Load them, with a database, into the shell:

```bash
set -a; . ./.env.identity; DATABASE_URL=postgres://…; set +a
```

Migrate:

```bash
pnpm --filter @slaag/db migrate
```

Invite the first administrator and open the printed link:

```bash
pnpm -s --filter @slaag/worker bootstrap-admin you@example.com --print-link
```

Start the back office (port 3001):

```bash
pnpm --filter @slaag/backoffice dev
```

`pnpm --filter @slaag/web dev` starts the web app on port 3000, and `pnpm --filter @slaag/worker start` the worker.

`pnpm check` runs everything that needs no database. `DATABASE_URL=… pnpm test:db` runs the rest and **empties the `identity`, `content` and `system` tables**: throwaway databases only.

### Settings

| Variable | What it is |
|---|---|
| `IDENTITY_HASH_KEY` | 32 bytes, base64. Hashes codes, tokens and addresses. Changing it ends every open code, link and hand-over |
| `IDENTITY_SEAL_KEY` | 32 bytes, base64. Encrypts emails waiting to be sent |
| `IDENTITY_SIGN_IN_SECRET` | 32 characters or more. Each site and app derives its own secret from it. Changing it signs everyone out |
| `IDENTITY_SIGNING_KEYS` | JSON list of signing keys; exactly one is `current` |
| `IDENTITY_SITES` | JSON: each brand's address and Google client, and the back office's. Brands come from here until brand records exist |
| `TRUSTED_PROXY_HOPS` | How many of our own proxies stand in front (default 1). **If wrong, per-address limits count the wrong address** |

A missing or malformed value stops the app at its first use of Identity. The message names the variable, never its value.

### Rotating the signing key

1. Add a new key to `IDENTITY_SIGNING_KEYS` as `verifyOnly`. Deploy everywhere.
2. Make it `current` with `since` set to now. Mark the old key `retiring` with the same `since`. Deploy.
3. After 30 days remove the old key.

The worker checks the keys daily and logs `ALERT identity signing keys` on a problem. **Review:** nothing forwards that log line to a person yet.

## The six early build checks

All six were tested with real Better Auth 1.7 and PostgreSQL, with Google faked.

| # | Question | Answer |
|---|---|---|
| 1 | Does Google's `auth_time` reach us? | Yes, when Google sends it |
| 2 | Can the hooks share Slaag's transaction? | **No.** The repair path (I62) stands: the User is created again at the next sign-in. Tested by losing the write, and with six sign-ins at once |
| 3 | Can several instances share the tables? | Yes. Each has its own secret and stamps its own scope; a sign-in used in the wrong app is refused |
| 4 | Do rate limits work across servers? | Yes, but only per address and path. **Per-email limits are ours** |
| 5 | Do the hooks run on verification, reset and "sign out everywhere"? | On the first two. "Sign out everywhere" is our own endpoint. A reset ends sign-ins inside Better Auth first, so losing our write is safe |
| 6 | Does the email callback get the link? | Yes. The link was not readable in the outbox, the deliveries, Better Auth's table or the log |

## The vertical slice

Run on PostgreSQL with independent connections, from a parent signing up to a child starting prep, for one web and one Android device with a sibling linked.

| Failure tried | Outcome |
|---|---|
| Redemption answer lost, then retried | The child gets the same link back |
| 12 redemptions of one code at once | One link |
| 40 guesses across two servers | 10 were looked at |
| One challenge used 12 times at once | Works once |
| Several codes issued at once | One stays live |
| Unlink while a session starts (I56) | The session that passed its check counts; no new one starts |
| Crash between Better Auth and our write | Repaired at the next sign-in |
| Child removed while a code is redeemed | No link survives |
| Account suspended | The child can only send answers; questions are cleared after that |
| Two administrators removing each other | One stays |
| Account erased twice | Same result; the person's other brand is untouched |

The same cases then ran through the web app's cookie routes and Android's token routes.

### What used stand-ins

- **Account:** membership, children, parents and its events.
- **Billing:** active or suspended.
- **Prep:** only the "is this sign-in still live" call.
- **Notifications:** the test takes the email itself. Notifications' own test now follows the real email.
- **Google.**

**Repeat these checks against each real context when it exists.**

## Decisions

### Where the build differs from the design

| Decision | Why | Review |
|---|---|---|
| Android parent sign-ins last **400 days and renew on use**, not 3650 days | Better Auth refuses a longer cookie lifetime | A parent who doesn't open the app for 400 days signs in again. Acceptable? |
| Better Auth sits behind our own **closed front door** (`provider-handler.ts`): only listed paths work, with our own answers | Its extra endpoints and error texts would otherwise be public | Adding a sign-in feature means adding its path |
| Links in emails carry the token after `#`, and the page acts only on a button press | Tokens stay out of server logs, and mail scanners can't use them up | — |
| The front door needs JSON and an `Origin` that matches the site | Stops other sites from acting for a signed-in person (I53) | — |
| Addresses are stored only as keyed hashes; IPv6 is counted per /64 network | Personal data; one home has very many IPv6 addresses | — |
| `openapi.json` comes from `zod-to-openapi` | Already chosen in TECH-STACK | — |

### Sign-in

- **Signing up with an address that is already registered but unverified** sends a reset link, so its real owner can take over.
- **"Forgot password" on a Google-only account** sends a note to use Google. It creates no password.
- **Signing in through a verification link is not "fresh"**, so it does not unlock sensitive actions.
- **On the web, whoever signs in replaces the other.** A child linking in a parent's browser signs the parent out there. **Review:** likely when a parent tries linking on their own computer.
- **A browser with both a parent's and a child's sign-in** is refused once and the child's is cleared; the next request works.
- **Remaining risk.** Someone can register another person's address with their own password. If the owner then follows the verification link, that password works. I51 accepts this. **Raise it in the security review.**

### Children and devices

- **An unexpected server error never clears a device.** It answers `unavailable`, and the device keeps everything (I57).
- **Each link has its own key** that the page can't read out, saved before the code is sent. A retry uses the same key.
- **Signatures** are accepted in both standard forms, because browsers and Android produce different ones. Server and browser are tested against the same samples; Android must be too.
- **Hand-over on the web ends the parent's sign-in.** On Android the app chooses. A new parent sign-in ends the hand-over; Android sends it in the `slaag-hand-over` header.

### Staff and erasure

- **The first administrator** comes from a command that refuses once one is active. The link prints only with `--print-link`, because whoever holds it becomes administrator.
- **Permissions are read on every request**, so a removal applies to the next click.
- **Looking up a family by email** is a POST, so addresses don't land in web-server logs.
- **The final "your account was deleted" email** stays encrypted for at most 30 days, then goes (`finalDeliveryLifetime`; NOTIFICATIONS-CONTEXT.md N26).

### Changes outside Identity

- Content's `customer` actor became `parent` and `child` (I23). Reports are limited to the reporter's own account. Migration 0012 renames old records.
- The worker has one relay for all contexts; Content no longer creates its own.
- The dependency rules now cover Identity, shared code, Better Auth and fakes. `node_modules` is no longer excluded, because library rules never saw the import. Deliberately wrong fixtures prove that the main rules fire.

## After the development review

[IDENTITY-DEV-REVIEW.md](IDENTITY-DEV-REVIEW.md) made four findings. **All four were right and are fixed**, each with the regression test it asked for. Two pointed to a wider problem, so the fix goes further than the finding.

| Finding | What changed |
|---|---|
| 1. A code issued while its parent is being removed survives (I54) | A code now links only if its issuer has been a parent of the account, without a break, since before issuing it: the same rule as a hand-over. Issuing asks Account too, so a removed parent's late request can't replace someone else's code. Linked devices don't depend on it |
| 2. Removing one child ends a sibling's child mode (I55, I64) | The server now separates "this child is refused" from "child mode is over", and only the second clears the hand-over. **Also fixed:** a refused *linked device* cleared the access cookie even when it belonged to a sibling. The cookie now goes only if it belongs to the child refused. The answer to the device is unchanged; `openapi.json` tells Android to keep the token |
| 3. Retyping a code loses the link (I58) | The browser reads a code with the server's own function, now exported as `parseLinkCode`. **Also fixed:** a typing mistake between two tries lost the key as well, so keys are now kept per code |
| 4. A failed deletion is never retried (I57, I64) | Dropping the link and noting the deletion are one step in the browser's storage, and the note goes only once the deletion has worked. Hand-over refusals use the same path. A child who has a link again, or is let in again, keeps their data |

Choices to know about:

- **No shared lock with Account for finding 1.** The check runs just before the transaction, because a transaction that waits for a second database connection can block the whole pool under load. The remaining overlap: a parent removed in the milliseconds after the check can still replace another parent's code. That code can't be used, and the other parent issues a new one.
- **If Account is down,** linking answers "unavailable", and a right code doesn't count as a wrong attempt.
- **For the web screens:** the learner app must call `LinkedChild.retryCleanups()` when it starts.

## Google: check with a real client

1. **Turn on "Session age claims"** for the Google client. Only then does Google say when the person last signed in ([Google's security bundle](https://developers.google.com/identity/siwg/security-bundle)).
2. **Check that "confirm it's you" makes Google ask again.** There are reports that Google may ignore that request.

Without the time from Google, Slaag plays it safe: a Google sign-in on the web never counts as fresh, and confirming through Google is refused. **Parents who use only Google then can't do sensitive actions on the web.** Parents with a password are not affected.

## Left to do

1. Account and Billing, wired in at `apps/web/src/server/composition.ts`. Notifications is [built](NOTIFICATIONS-IMPLEMENTATION.md) but needs a real email account.
2. Web screens: sign up, verify, reset, link a device, profile picker, child mode. Call `retryCleanups()` at start. Add browser tests for the key store and the hand-over across tabs with them.
3. Back-office screens for staff and support lookup.
4. The Android client, tested against the shared signing samples.
5. A real Google client, as above.
6. An independent security review before launch.
7. Forwarding of the signing-key alert.
