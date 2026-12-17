# Identity & Access Context

Logical design only: technology-neutral. Components are named by role; technology choices live in [../TECH-STACK.md](../TECH-STACK.md) (*Identity & access*). Requirements: [../PRD.md](../PRD.md) (AC-A1–A1d, A2, A8–A12, A17, AC-B2, B5, B5a, AC-X7, AC-C35). Decisions and rationale: [ARCHITECTURE.md](ARCHITECTURE.md) (Bounded Contexts, Aggregates, Paths that must not race, Module Design S9, Usage limits, Decision Log).

This document is the **inventory** of the Identity & Access context: from a person signing in (a parent, a staff member) or a device being linked to a child, to every request reaching a use case with a known **actor**. It covers the context's model, lifecycles, use cases, ports, inbound and outbound adapters, the published interface, and how authentication here meets authorisation in the use cases. Points still open are listed in [Open points](#11-open-points).

> **Status: draft for review (2026-12-17).** Decisions marked *(proposed)* are new in this document and need the owner's confirmation before they go into ARCHITECTURE.md's Decision Log.

---

## 0. Roles

| Role | May do here |
|---|---|
| **Visitor** (not signed in) | Register, sign in, verify an email, reset a password; on a child's device or browser, redeem a link code |
| **Parent** (any User with the Parent role in an account) | Sign out, re-authenticate, switch the parent's own app to a child profile, issue link codes and see and revoke linked devices **for the account's children** |
| **Account owner** (the Parent who registered and pays) | Nothing extra in this context: owner-only actions (billing, deletion, inviting and removing parents) are Account's and Billing's rules (AC-A1c). Identity supplies the **fresh sign-in** they require (AC-A1d) |
| **Child on a linked device** | Refresh the device's access token; pick a profile on a shared device. Nothing else here |
| **System administrator** | Grant and revoke staff permissions; see users, sign-in methods and linked devices in the back office; revoke a device for support |
| **Content curator, Moderator** | Sign in to the back office; nothing else here |
| **Scheduler** (system actor) | Runs Identity's jobs (purge expired codes and verification tokens, erasure steps) |

**Inbound adapters authenticate; use cases authorise** (Decision Log 2026-12-05). Identity's job ends at a verified **principal** ("this request comes from User U" or "from linked device D for child C"). Whether that principal may do an operation is decided by the use case, from the **actor** the request-context resolver builds (section 8.1).

## 1. Scope

| In scope | Out of scope (other contexts or later) |
|---|---|
| Users (parents, children, staff) and their sign-in identity; sign-in methods (Google, email and password) and identity linking on a verified email; email verification, password reset, sign-in rate limiting; parent sign-ins on web and Android, sign-out, re-authentication and the fresh-sign-in window; child mode on the parent's own app; device-link codes, linked devices, device credentials and 30-minute device access tokens; staff permissions; **authenticating every request** into a principal; erasing identity data on account deletion | Accounts, members, roles, the account owner and **invitations of a second parent** (Account, see O-I1); POPIA consent (Account); learner profiles and children's names (Account); Access per product (Billing); sending verification, reset and code emails (Notifications, from Identity's events; see O-I9); per-device support timeline (a read model). **Later:** cross-brand sign-in across domains (O-I6, before brand #2); email-address change (O-I7); staff two-factor sign-in (O-I4) |

---

## 2. Model at a glance

Four ideas carry the design:

1. **A User is a person, not a login.** One `User` per verified email, whatever the sign-in method (AC-A1b). A parent may sign in with Google and with email and password; both are **sign-in methods** of the same User. A child is a User with **no** sign-in methods. Staff are Users with **staff permissions**. Accounts, members and roles live in Account: Identity never knows which account a User belongs to.
2. **Two principals, never mixed.** A request is authenticated either as a **User** (through a parent or staff **sign-in**) or as a **linked device acting for one child** (through a device access token). A child never holds a parent's credential; revoking a device never touches the parent's sign-ins (TECH-STACK › *Child device linking*).
3. **Children get in by a parent's code, not a login.** A parent issues a one-time `DeviceLinkCode` for one child; a device redeems it and becomes a `LinkedDevice` with a long-lived **device credential**, which it uses only to obtain **30-minute access tokens**. Revocation blocks the next refresh (no-race invariant 13).
4. **Sign-in is a commodity; device linking is ours.** Parent and staff sign-in run on the self-hosted sign-in provider behind a partial boundary (only `UserId` and a few facts cross it). Device linking is a small module Slaag owns, with focused tests and a security review before early access.

```
User ── SignInMethod (google | email-password)      ← sign-in provider's records, in the identity schema
  │  └─ SignIn (web cookie | Android bearer)          one per signed-in browser or app
  │        authenticatedAt, childMode?
  ├── StaffPermissions (content curator | moderator | system administrator)
  │
  └── (child User, no sign-in methods)
         └── LinkedDevice ── DeviceCredential (hashed)  ── issues ──► DeviceAccessToken (30 min, signed)
                ▲
          DeviceLinkCode (hashed, 15 min, single use)  ◄── issued by a parent for this child
```

---

## 3. Layers and code shape

The four rings from [ARCHITECTURE.md › Layer Map](ARCHITECTURE.md#layer-map--dependency-rule), applied to Identity & Access. Dependencies point inward only. Same entry points as Content (Decision Log 2026-12-10, R19): `@slaag/core/identity` (published interface and contract, any context and the edge), `@slaag/core/identity/server` (composition roots only).

```
identity/
  domain/                 ← ring 1: no I/O, no framework
    users/                User, UserKind (parent | child | staff), NormalisedEmail
    devices/              DeviceLinkCode, LinkedDevice, LinkCodeAlphabet, DeviceTokenPolicy
    staff/                StaffPermissions
    sign-in/              FreshSignIn rule, ChildMode
    contract/             Principal, published events (published language)
  application/            ← ring 2
    use-cases/            one file per command (section 6)
    queries/              linkedDevices, users for support, emailOf
    ports/                SignInProvider, DeviceTokenSigner, SecretHasher, repositories, … (section 7)
  adapters/               ← ring 3
    inbound/              sign-in provider hooks, event and job handlers
    outbound/             sign-in provider (configuration + mapping), token signer, repositories
```

The sign-in provider's HTTP routes (`/api/auth/*`), cookies and bearer handling are mounted by each app (`apps/web`, `apps/backoffice`) from a configuration built in `identity/adapters/outbound`; they never reach the domain. The **request-context resolver** lives at the edge in each app and is the one place where Identity, Account and Billing meet per request (section 8.1).

---

## 4. Domain layer

### 4.1 Aggregates

| Aggregate | Identity | Holds | Invariants |
|---|---|---|---|
| **User** | `UserId`; unique on **normalised email** (parents and staff) | Kind (parent, child, staff, or parent + staff, O-I4), normalised email and **email verified** flag (none for a child), display name from sign-up, sign-in methods (as references to the provider's records), created, erased-at | One User per verified email, whatever the method (AC-A1b); an unverified email/password registration never takes over a User whose email is verified elsewhere (linking happens **only on a verified email**); a child User has no email and no sign-in methods and can't gain one; an erased User has no email and no sign-in methods |
| **DeviceLinkCode** | `DeviceLinkCodeId`; unique on the **code hash** while live | Child `UserId`, brand, issuing parent `UserId`, code hash, issued-at, expires-at (issued + 15 min), state | Single use, one child, valid 15 minutes (AC-A9); redeemed **at most once** (conditional update: live and unexpired → Redeemed); at most **one live code per child per brand**: issuing a new one supersedes the previous *(proposed, O-I8)* |
| **LinkedDevice** | `LinkedDeviceId` (`DeviceId` in other contexts) | Child `UserId`, brand, **installation ID** (random, generated by the app or browser on first run, used only to group links and to rate-limit), device label (model or browser, from device metadata), platform (Android, web), credential hash, linked-at, linked-by (parent `UserId`), last refreshed at, state, revoked-at and by whom, revocation reason | One child per linked device *(proposed, O-I10)*: a device used by two siblings holds two links, each with its own credential; a revoked device can't obtain a new access token (invariant 13); revocation is final (re-linking creates a new LinkedDevice); per brand (AC-B5a: each brand has its own app) |
| **StaffPermissions** | `UserId` of a staff User; before first sign-in, keyed by the invited **email** | Set of permissions (content curator, moderator, system administrator), granted-by and when, history | Only a system administrator changes permissions; there is always at least one system administrator; a system administrator can always act (CONTENT-CONTEXT › Roles) |

**SignIn** (a parent's or staff member's signed-in browser or app) is the sign-in provider's record, not a Slaag aggregate. Slaag reads two facts from it through the `SignInProvider` port (`authenticatedAt`, `childMode`) and writes them only through that port. The word for it in Slaag's code is **sign-in**, never "session" (glossary: a session is a prep session).

### 4.2 Value objects

| Value object | Meaning |
|---|---|
| `NormalisedEmail` | Trimmed, lower-cased email; the uniqueness key. No provider-specific rewriting (dots, `+` tags): two addresses are the same only if they normalise to the same string |
| `Principal` | What authentication proved: `User { userId, signInId, authenticatedAt, childMode? }` · `LinkedDevice { deviceId, childId, brandId }` · `Staff { userId, signInId, permissions }` · `Anonymous`. The published output of `authenticate` |
| `LinkCode` | ~8 characters from an **unambiguous alphabet** (no 0/O, 1/I/L), shown grouped as `XXXX-XXXX`; the QR encodes a brand deep link carrying the same code. Only the hash is stored |
| `DeviceCredential` | Opaque, high-entropy secret (≥ 256 bits) returned once at redemption; stored only as a hash |
| `DeviceAccessToken` | Signed, 30-minute token: device ID, child ID, brand, issued-at, expires-at, key ID. Verified **without a store lookup** |
| `FreshSignIn` | A sign-in whose `authenticatedAt` is within **10 minutes** (AC-A1d) |
| `ChildMode` | A parent's sign-in switched to one of the account's children (AC-A11): child ID and when it started |
| `StaffPermission` | Content curator · moderator · system administrator (AC-C35; no teacher role) |
| `RevocationReason` | Removed by parent · removed by support · child removed from account · account deleted |

### 4.3 Domain policies and rules

| Policy / rule | Decides |
|---|---|
| **Identity linking** (AC-A1b) | A Google sign-in whose email (verified by Google) matches a User attaches the Google method to that User. An email/password registration on an email that already has a User does **not** create a second User: the person is told to sign in (or reset the password), and the password method is attached only after the email is verified through the link. Never link on an unverified email |
| **Email verified** | Google's email counts as verified; email and password needs the verification link (AC-A1a). Checkout requires it (Billing's precondition, read through `isEmailVerified`) |
| **Password policy** | Minimum strength (length ≥ 10 and not on a common-password list *(proposed)*); stored only as strong salted hashes, by the provider (AC-A1a) |
| **Sign-in rate limit** | Repeated failed sign-ins per email and per IP are slowed and then blocked for a window (AC-A1a); same for password-reset and verification requests |
| **Fresh sign-in** (AC-A1d) | Deleting the account, changing billing and removing a parent need `authenticatedAt` within 10 minutes. Re-authentication: password, Google, or a **one-time code by email** (AC-A17, A11). The emailed code re-authenticates an existing sign-in only; it is never a way to sign in (AC-A12: no email-link login) |
| **Child mode** (AC-A11) | A parent's own app can switch to one of the account's children without linking. While in child mode, the sign-in authenticates as that **child**: parent screens and actions are refused. Leaving child mode needs a fresh sign-in (web), or the phone's biometrics or screen lock (Android, O-I2) |
| **Link-code issuing** | Only for a Child member of an account where the requester is a Parent member, in the brand of the request (authorised by the actor, section 8.1); supersedes the child's previous live code |
| **Redemption** | Code hash looked up; live and unexpired → Redeemed and a LinkedDevice created in one transaction. Expired, used, superseded or unknown codes get one neutral "code not valid" answer (AC-A12) with no hint which. Attempts rate-limited per IP and per installation ID (O-I5) |
| **Access token refresh** | Credential hash matches a LinkedDevice that is **not revoked** → new 30-minute token; updates last refreshed at. A revoked device gets "not linked" and the app deletes that child's cached questions and unsent answers and shows the "not linked" screen (AC-A12) |
| **Signing keys** | Access tokens are signed with a current key; the previous key is accepted until its tokens expire, so keys rotate without signing devices out |
| `IdentitySettings` | Decided defaults in one place: link-code lifetime 15 min; access-token lifetime 30 min; fresh-sign-in window 10 min; re-auth email code lifetime 10 min and single use; verification link 24 h; reset link 1 h; parent sign-in lifetime (O-I3); redemption and sign-in rate limits |

### 4.4 Domain events

**Published** (contract, other contexts may subscribe):

| Event | When | Consumers |
|---|---|---|
| `UserRegistered { user, brand }` | A new parent User is created (first sign-in by any method) | Account (start onboarding for the brand), Marketing (touchpoint link) |
| `EmailVerificationRequested { user, brand, link }`, `PasswordResetRequested { user, brand, link }`, `ReauthCodeRequested { user, brand, code }` | The sign-in provider asks for an email to be sent | Notifications only (O-I9) |
| `DeviceLinked { device, child, brand, linkedBy }` | A code is redeemed | Read models (support timeline, parent's device list) |
| `DeviceRevoked { device, child, brand, reason }` | A linked device is revoked | Read models; Prep (stop counting the device as active) |
| `UserErased { user }` | A User's identity data is erased | Read models that keep a user's name or email |

**Internal:** `LinkCodeIssued`, `LinkCodeRedeemed`, `StaffPermissionsChanged` (audited).

---

## 5. Lifecycles

**Device link code**
```
 Issued ──(redeemed within 15 min)──► Redeemed
    ├──(15 min pass)──────────────► Expired
    └──(parent issues another for the same child)──► Superseded
```
Codes are purged a day after they stop being live; their hashes are never reused while live.

**Linked device**
```
 Active ──(parent removes | support removes | child removed from account | account deleted)──► Revoked
```
While Active, the device refreshes its access token every ≤ 30 minutes. After revocation the device keeps working until its current token expires (**at most 30 minutes**, invariant 13), then the refresh fails and the app clears that child's data. Re-linking is a new code and a new LinkedDevice.

**Parent sign-in (web or Android)**
```
 Signed in (authenticatedAt) ──(re-authenticate)──► Signed in (authenticatedAt = now)
      │   ▲
      │   └──(leave child mode: fresh sign-in, or biometrics on Android)──┐
      └──(switch to child)──► Child mode (child C) ──────────────────────┘
      └──(sign out | expires | User erased)──► Ended
```

**Staff permissions**
```
 Invited (email, permissions) ──(first Google sign-in with that email)──► Active ──(revoked)──► None
```
Back-office sign-in is refused for a User with no staff permissions. A revocation applies on the next request: the back office checks permissions on every request (low volume), unlike device tokens.

---

## 6. Application layer: use cases

One use case per operation. Each loads aggregates, calls domain behaviour, saves, and publishes events through the outbox; no business rules live here. Parent sign-in, registration, verification and password reset are **the sign-in provider's own flows**; the use cases below are what Slaag adds around them.

### 6.1 Parent sign-in (around the provider)
| Use case | Actor | Does |
|---|---|---|
| `OnUserCreated(providerUser)` | Sign-in provider hook | Creates the Slaag `User` (kind parent) with the same `UserId`; publishes `UserRegistered` with the brand of the request |
| `OnSignInMethodLinking(user, method)` | Sign-in provider hook | Enforces the identity-linking rule (4.3): allows linking only on a verified email |
| `Reauthenticate(signIn, proof)` | Parent | Password, Google or emailed code → `authenticatedAt = now` on the sign-in |
| `RequestReauthCode(signIn)` | Parent | Issues a 10-minute single-use code; publishes `ReauthCodeRequested` |
| `EnterChildMode(signIn, child)` | Parent (authorised for that child) | Sets child mode on the sign-in |
| `LeaveChildMode(signIn)` | Parent | Requires a fresh sign-in (web) or the Android unlock proof (O-I2); clears child mode |

### 6.2 Device linking
| Use case | Actor | Does |
|---|---|---|
| `IssueLinkCode(child)` | Parent (any parent level) of the child's account, not in child mode | Supersedes the child's live code; creates a new code; returns the code and the QR payload **once** |
| `RedeemLinkCode(code, installationId, deviceMetadata)` | Visitor (child's device or browser) | Rate limit → redemption rule → LinkedDevice + credential → `DeviceLinked`; returns the credential **once** and a first access token |
| `RefreshDeviceAccessToken(credential)` | Linked device | Access-token refresh rule (4.3) |
| `RevokeDevice(device, reason)` | Parent of the child's account; system administrator (support) | Revoked; `DeviceRevoked` |
| `RevokeDevicesOfChild(ChildRemoved)` | Event handler (Account) | Revokes every link of the child, reason "child removed from account" |

### 6.3 Staff
| Use case | Actor | Does |
|---|---|---|
| `InviteStaff(email, permissions)` | System administrator | Creates the permissions record keyed by email; the person signs in to the back office with Google |
| `ChangeStaffPermissions(user, permissions)` | System administrator | Keeps at least one system administrator; audited |
| `OnStaffSignIn(providerUser)` | Back-office sign-in provider hook | Binds an invitation to the User on first sign-in; refuses the sign-in if the User has no permissions |
| `BootstrapFirstAdministrator(email)` | Operator script (system) | Only when no system administrator exists |

### 6.4 Account erasure
| Use case | Actor | Does |
|---|---|---|
| `EraseIdentityData(AccountErasureDue)` | Event handler | Ring-fenced to the brand being deleted (AC-A17): revokes every linked device of the account's children **in that brand** (reason "account deleted"); erases child Users that belong to no other brand membership; for each parent, **detaches** the User from the deleted account (Account removes the membership). If the parent belongs to **no** remaining account or brand, the User's email, name and sign-in methods are removed, every sign-in ends, and `UserErased` is published, so a later sign-up with the same identity creates a new User and account. Otherwise the parent keeps their sign-in (AC-A17 "a fresh start") |

### 6.5 Jobs
| Use case | Actor | Does |
|---|---|---|
| `PurgeExpiredCodes` | Scheduler, hourly | Deletes codes and re-auth codes a day past their expiry, and expired verification and reset tokens |
| `RotateSigningKey` | Operator or scheduler | Adds a new access-token key; old keys retired after 30 minutes |

### 6.6 Queries
| Query | Used by | Returns |
|---|---|---|
| `authenticate(requestCredentials)` | Request-context resolver (every request) | `Principal` (section 4.2) or `Anonymous`; a device token is verified by signature and expiry only |
| `isEmailVerified(user)` | Billing (`StartCheckout` precondition) | Boolean |
| `emailOf(user)` | Notifications (sending), Marketing (audience uploads, hashed in the adapter) | Email or none (child, erased) |
| `linkedDevices(children, brand)` | Parent's device list (AC-A12) | Per child: label, platform, linked at, last seen, linked by |
| Back office: user lookup by email, sign-in methods (no secrets), linked devices, staff permissions | System administrator (support) | No password hashes, credentials or tokens ever |

---

## 7. Ports (owned by the application layer)

| Port | Operations (in short) | Boundary |
|---|---|---|
| `SignInProvider` | `authenticate(cookie \| bearer) → { userId, signInId, authenticatedAt, childMode? } \| none`; `setAuthenticatedAt(signIn)`; `setChildMode(signIn, child?)`; `endSignIns(user)`; `removeSignInMethods(user)` | Partial: the provider exposes only `UserId` and these facts (ARCHITECTURE › Boundary map) |
| `DeviceTokenSigner` | `sign(claims) → token`; `verify(token) → claims \| invalid`; key rotation | Full |
| `SecretHasher` | `hash(secret)`, `matches(secret, hash)` for link codes, re-auth codes and device credentials (fast keyed hash: these are high-entropy or short-lived and rate-limited, not passwords) | Partial |
| `SecretGenerator` | Link codes from the alphabet, device credentials, re-auth codes | Partial (the kernel's `Random`) |
| `RedemptionLimiter` | `attempt(ip, installationId) → Allowed \| Blocked{retryAfter}` | Partial (O-I5) |
| Repositories | `Users`, `DeviceLinkCodes`, `LinkedDevices`, `StaffPermissions`; conditional updates for redemption and refresh | Full |
| `EventPublisher`, `JobQueue`, `Clock` | As elsewhere | Shared |

## 8. Inbound adapters

| Inbound adapter | Driven by | Calls |
|---|---|---|
| **Sign-in provider routes** (`/api/auth/*` in `apps/web`; a separate staff instance in `apps/backoffice`, Google only) | Parents, staff | Provider flows; hooks → 6.1, 6.3 |
| **Parent web server functions** | Parents | `Reauthenticate`, `RequestReauthCode`, child mode, `IssueLinkCode`, `RevokeDevice`, `linkedDevices` |
| **Mobile API** (`/api/mobile/v1/*`) | Android app | Google ID-token sign-in and email/password sign-in returning a bearer token (TECH-STACK › *Android session model*); the same parent calls as the web; `RedeemLinkCode`, `RefreshDeviceAccessToken` |
| **Child web routes** | A child's browser | `RedeemLinkCode`, `RefreshDeviceAccessToken` (credential in an httpOnly, Secure cookie scoped to the refresh path; access token in a second httpOnly cookie) |
| **Back-office server functions** | System administrators | 6.3, support queries, `RevokeDevice` |
| **Event and job handlers** | Outbox, job queue | `RevokeDevicesOfChild`, `EraseIdentityData`, 6.5 |
| **Published interface** (in-process) | Request-context resolver, Account, Billing, Notifications, Marketing | `authenticate`, `isEmailVerified`, `emailOf`, `linkedDevices` |

### 8.1 The request-context resolver (edge, S9)

One resolver per app, run once per request before any use case. It turns credentials into an **actor** that use cases authorise:

1. **Brand** from the domain (web) or app ID (Android); unknown → rejected (AC-B2). **Language** within the brand (AC-B3).
2. **Principal** from `identity.authenticate`.
3. **Membership** from Account's published interface: for a User principal, the account and role in this brand (parent or owner), and its children; for a device principal, the child's account.
4. **Access** from Billing (`access(account, brand, product)`), read live, so a suspension blocks children on the next request (AC-A15) whatever their device token says.
5. The **actor**, a plain value passed inward. Proposed shape, replacing today's `customer` variant in `@slaag/core/shared` *(proposed)*:

```
Actor =
  | { kind: "parent", userId, accountId, brandId, owner: boolean, authenticatedAt, children: ChildId[] }
  | { kind: "child",  childId, accountId, brandId, via: { device: DeviceId } | { parentApp: UserId } }
  | { kind: "staff",  userId, roles }
  | { kind: "system", process }
```

A parent sign-in in child mode resolves to a **child** actor (`via: parentApp`), so no parent use case can be reached from it (AC-A11). Use cases authorise with small shared helpers next to today's `requireCurator`: `requireParentOf(actor, child)`, `requireOwner(actor)`, `requireFreshSignIn(actor, clock)`, `requireChild(actor, child)`. Each rule lives once, next to its operation, valid for every entry point.

The staff resolver (`apps/backoffice`, today's dev-only `staffAuth` middleware) becomes: brand none, principal from the staff sign-in instance, permissions from `StaffPermissions` → `{ kind: "staff" }`.

## 9. Outbound adapters

| Port | Adapter role | Current choice ([TECH-STACK.md](../TECH-STACK.md)) |
|---|---|---|
| `SignInProvider` | Self-hosted sign-in library with Google OAuth, email/password, verification, reset, rate limiting, bearer tokens | Better Auth, tables in the `identity` schema. Its own table names clash with Slaag's language (its `account` = Slaag's **sign-in method**, its `session` = Slaag's **sign-in**): they are renamed through its model-name settings to `sign_in_method` and `sign_in` |
| `DeviceTokenSigner` | Signed tokens with key IDs | Asymmetric or HMAC signing with keys from the secret store (choice at build time) |
| Repositories | System of record | PostgreSQL `identity` schema, its own database role (`slaag_identity`, ARCHITECTURE › data) |
| `RedemptionLimiter` | Counters per window | PostgreSQL, or the Usage Limits module (O-I5) |
| `EventPublisher`, `JobQueue` | Outbox, queue | PostgreSQL outbox, pg-boss |

### 9.1 The published interface

```
authenticate(requestCredentials) → Principal
isEmailVerified(user) → boolean
emailOf(user) → Email | none
linkedDevices(children, brand) → LinkedDeviceSummary[]
createChildUser() → UserId          (Account, when a child is added)
```
plus the events in section 4.4. Never credentials, hashes, tokens, the provider's records or rate-limit state.

---

## 10. End-to-end flows

**Parent registers with email and password, later uses Google**
1. Parent registers on the brand's domain → provider creates the user (unverified) → `OnUserCreated` → User + `UserRegistered` → Account starts onboarding (consent, AC-A2). The verification link goes out (`EmailVerificationRequested` → Notifications).
2. Parent clicks the link → email verified → checkout is now allowed.
3. Weeks later the parent taps "Sign in with Google" with the same address → linking rule: verified match → Google method attached to the same User; same account (AC-A1b).

**Parent links a child's phone**
1. Parent (web) picks the child → `IssueLinkCode` → code `K7QM-2XRP` and QR, valid 15 minutes.
2. On the child's phone, the brand's app scans the QR → `RedeemLinkCode` → LinkedDevice, credential stored encrypted with a Keystore key, first access token.
3. Every ≤ 30 minutes the app refreshes the token. Each request carries the token; the resolver verifies it without a store lookup and reads Access live.
4. A sibling is linked to the same phone with a second code → second LinkedDevice; the app shows both names (AC-A11).

**Parent removes the phone**
1. `RevokeDevice` → Revoked, `DeviceRevoked`.
2. Within 30 minutes the app's refresh fails with "not linked" → it deletes that child's cached questions and unsent answers and shows the "not linked" screen (AC-A12; timing O-I11).

**Child on the parent's own phone**
1. Parent taps the child's name → `EnterChildMode` → the sign-in now resolves to a child actor.
2. To get back, the parent unlocks with biometrics (Android) or signs in again (browser) → `LeaveChildMode`.

**Parent deletes the account**
1. Parent re-authenticates (fresh sign-in) and confirms; Account publishes `AccountErasureDue`.
2. `EraseIdentityData`: the brand's linked devices are revoked; a parent with no other membership loses email and sign-in methods; signing up again later creates a new User and account.

---

## 11. Open points

### Already decided (ARCHITECTURE.md, TECH-STACK.md)
| # | Point | Decision |
|---|---|---|
| I1 | Sign-in library | Self-hosted Better Auth; Google + email/password; automatic linking on a verified email; bearer plugin for Android |
| I2 | Children's access | Parent-issued one-time code or QR, 15 minutes, single use; a small Slaag-owned device-credential module outside the sign-in library |
| I3 | Device revocation timing | 30-minute access tokens verified without a store lookup; a revoked device stops within 30 minutes (Decision Log 2026-11-16, user decision) |
| I4 | Android parent sign-in | Credential Manager → Google ID token → provider ID-token sign-in; bearer token in the Keystore |
| I5 | Who authorises | Inbound adapters authenticate; use cases authorise (2026-12-05) |

### Still open
| # | Open point | Suggested direction |
|---|---|---|
| O-I1 | Who owns **parent invitations** and the **owner** flag (AC-A1c) | **Account**: an invitation is about membership (account, role, 7-day expiry); Identity only signs the invitee in. Account accepts the invitation when the signed-in User's verified email matches |
| O-I2 | Leaving child mode on **Android** with biometrics (AC-A11) | On entering child mode the app keeps the parent's bearer token only under a Keystore key that requires biometrics or the screen lock, and uses a child-mode sign-in meanwhile; unlocking releases the token and calls `LeaveChildMode`. The server never sees biometrics |
| O-I3 | How long a parent sign-in lasts | Web: 30 days, extended on use. Android: until signed out or the password is reset. Every sign-in of a User ends on password reset and on erasure |
| O-I4 | Staff sign-in details | Same `User` table; staff sign in only to the back office, with Google only, through a separate provider instance and cookie on the back-office subdomain. Open: restrict to one Google Workspace domain; require two-factor before launch; can a staff member also be a parent with the same User (suggest yes, the two sign-ins are separate) |
| O-I5 | Rate-limiting code redemption | Per IP and per installation ID (e.g. 10 attempts per 15 minutes, then blocked for an hour), as **definitions in the Usage Limits module** if it can take IP and installation subjects; otherwise a small counter table in `identity`. With ~31⁸ possible codes and a 15-minute life, guessing is impractical at that rate |
| O-I6 | Cross-brand sign-in across domains (K7) | Unchanged: research before brand #2. Nothing here assumes one domain: Users are brand-free, sign-ins and linked devices carry the brand |
| O-I7 | Email change, and a Google account whose email changes | Out of scope for early access; support handles it in the back office (Decision Log 2026-12-09: support functions). Revisit with the first requests |
| O-I8 | One live code per child, or several | One: a new code supersedes the old one. Simpler to explain and to rate-limit; two phones in a row take two codes anyway |
| O-I9 | Verification, reset and re-auth emails: sent by the provider or by Notifications | **Notifications**, from Identity's events, so every email follows the brand and language (AC-A27 style, AC-B6, AC-X1). The provider's own email sending stays unused |
| O-I10 | One credential per child link, or per installation | **Per child link** (proposed above): revoking one sibling never touches the other, and a device shared by children of two accounts (rare) needs no special case. The app or browser holds one credential per linked child |
| O-I11 | PRD AC-A12 says removal applies "on the device's next request"; the architecture allows up to 30 minutes | The architecture wins on timing (PRD staging note). Optional narrowing at low cost: also check the LinkedDevice when a **prep session starts** (one lookup per session, not per request). Update AC-A12's wording either way |
| O-I12 | Do child Users need to exist in Identity at all | Yes, as in ARCHITECTURE: one `UserId` space for members, linked devices and events. Created by Account through `createChildUser()`; nothing else is stored for a child here |
| O-I13 | Browser links that go stale (cookies cleared, old phone) | Show "last seen" in the parent's device list (AC-A12) so the parent can remove them; no automatic expiry in early access |
