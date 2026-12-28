# Identity & Access Context

Logical design only: technology-neutral. Components are named by role; technology choices live in [../TECH-STACK.md](../TECH-STACK.md) (*Identity & access*). Requirements: [../PRD.md](../PRD.md) (AC-A1–A1d, A2, A8–A12, A17, AC-B2, B5, B5a, AC-X7, AC-C35). Decisions and rationale: [ARCHITECTURE.md](ARCHITECTURE.md) (Bounded Contexts, Aggregates, Paths that must not race, Module Design S9, Usage limits, Decision Log).

This document is the **inventory** of the Identity & Access context: from a person signing in (a parent, a staff member, or a child through a linked device) to every request reaching a use case with a known **actor**. It covers the context's model, lifecycles, use cases, ports, inbound and outbound adapters, the published interface, and how authentication here meets authorisation in the use cases. Points still open are listed in [Open points](#11-open-points).

> **Status (2026-12-19):** reviewed with the owner; decisions I1–I67 are confirmed (I24–I33 from the design review of 2026-12-19) and logged in ARCHITECTURE.md. Still open: child sign-in on devices a parent didn't link (O-I15, later).

---

## 0. Roles

| Role | May do here |
|---|---|
| **Visitor** (not signed in) | Register, sign in, verify an email, reset a password; on a child's device or browser, redeem a link code |
| **Parent** (any User with the Parent role in an account) | Sign out, re-authenticate, switch the parent's own app to a child profile, issue link codes and see and revoke linked devices **for the account's children** |
| **Account owner** (the Parent who registered and pays) | Nothing extra in this context: owner-only actions (billing, deletion, inviting and removing parents) are Account's and Billing's rules (AC-A1c). Identity supplies the **fresh sign-in** they require (AC-A1d) |
| **Child** (a User with the Child role, signed in through a linked device) | Sign in in the background with the device's key; pick a profile on a shared device. Nothing else here |
| **System administrator** | Grant and revoke staff permissions; see users, sign-in methods and linked devices in the back office; revoke a device for support |
| **Content curator, Moderator** | Sign in to the back office; nothing else here |
| **Scheduler** (system actor) | Runs Identity's jobs (purge expired codes and verification tokens, erasure steps) |

**Inbound adapters authenticate; use cases authorise** (Decision Log 2026-12-05). Identity's job ends at a verified **principal**: "this request comes from User U, signed in with method M" (a password or Google sign-in by a parent or staff member, a child's linked device). Whether that principal may do an operation is decided by the use case, from the **actor** the request-context resolver builds (section 8.1).

## 1. Scope

| In scope | Out of scope (other contexts or later) |
|---|---|
| Users (parents, children, staff) and their sign-in identity; sign-in methods (parents and staff: Google, email and password; children: **linked devices**, and other methods later, O-I15) and identity linking on a verified email; email verification, password reset, sign-in rate limiting; parent sign-ins on web and Android, sign-out, re-authentication and the fresh-sign-in window; child mode on the parent's own app (a **stateless hand-over token**, I41); device-link codes, linked devices (a child's device-bound sign-in method), device keys and 30-minute access tokens; staff permissions; **authenticating every request** into a principal; erasing identity data on account deletion | Accounts, members, roles, the account owner and **invitations of a second parent** (Account, I8); POPIA consent (Account); learner profiles and children's names (Account); Access per product (Billing); sending verification, reset and code emails (Notifications, from Identity's events; see I17); per-device support timeline (a read model). **Later:** single sign-on across brand domains (not planned, I47); email-address change (I15); staff two-step verification (I13, D11) |

---

## 2. Model at a glance

Four ideas carry the design:

1. **A User is a person, not a login.** One `User` per person: parents, children and staff alike. A User has one or more **sign-in methods**; Accounts, members and roles live in Account, so Identity never knows which account a User belongs to. A parent's or staff member's email is unique: one User per verified email, whatever the method (AC-A1b).
2. **Every request is signed in as a User.** There is one kind of principal: *User U, signed in with method M*. The method says **how** the User proved who they are (password, Google, linked device), never **what they may do**: that comes from the User's role in an account (Account) or staff permissions (here), applied by the app the request arrived through. So a staff member's Google sign-in is the same method as a parent's; it counts as a staff sign-in only because it arrived through the back office's own sign-in, which is the only place staff permissions are read. A parent who is also staff stays one User, and a parent-app sign-in never carries staff rights.
3. **A linked device is a child's sign-in method: a background passkey.** A parent issues a one-time `DeviceLinkCode` for one child. The device that redeems it registers a **device key** and becomes a `LinkedDevice`: a sign-in method of the child's User, bound to that one device and brand. From then on the device signs the child in **silently in the background**, getting **30-minute access tokens**; there is nothing for the child to type. Revoking it is removing a sign-in method: the next background sign-in fails (no-race invariant 13). The child never holds a parent's credential, and removing a device never touches the parent's sign-ins.
4. **Room for other child sign-in methods.** Year 1 gives children **only** linked devices as a **sign-in method** (something the child keeps, AC-A8); child mode on a parent's app is **borrowed access** through the parent's hand-over, not a method of the child. A child may exist with neither (I67). Because a linked device is just one kind of sign-in method of the child's User, another kind can be added later without remodelling: for example, a child signing in on a device the parent didn't link, such as a school computer (O-I15). Which methods a child may have is a policy, not the shape of the model.

Parent and staff sign-in run on the self-hosted sign-in provider behind a partial boundary (only `UserId` and a few facts cross it). Linked devices are a small module Slaag owns, with focused tests and a security review before early access.

```
User (a person; children marked as such)
  │
  ├── SignInMethod
  │     ├─ google, email-password           ← parents and staff; the sign-in provider's records
  │     └─ LinkedDevice (child, one brand)  ← Slaag's module: device key, revocable
  │          ▲                                   └─ background sign-in ──► access token (30 min, signed)
  │          └─ created by redeeming a DeviceLinkCode (15 min, single use) issued by a parent
  │
  ├── SignIn (parent or staff: web cookie | Android bearer)   authenticatedAt
  ├── (child mode: a signed hand-over token held by the app; nothing stored, I41)
  └── staff permissions, an attribute of the User (content curator | moderator | system administrator; empty for everyone else)
```

---

## 3. Layers and code shape

The four rings from [ARCHITECTURE.md › Layer Map](ARCHITECTURE.md#layer-map--dependency-rule), applied to Identity & Access. Dependencies point inward only. Same entry points as Content (Decision Log 2026-12-10, R19): `@slaag/core/identity` (published interface and contract, any context and the edge), `@slaag/core/identity/server` (composition roots only).

```
identity/
  domain/                 ← ring 1: no I/O, no framework
    users/                User (child marker, staff permissions), SignInMethodKind, ChildSignInPolicy, NormalisedEmail
    devices/              DeviceLinkCode, LinkedDevice, LinkCodeAlphabet, AccessTokenPolicy
    sign-in/              FreshSignIn rule, HandOverToken policy
    contract/             Principal, published events (published language)
  application/            ← ring 2
    use-cases/            one file per command (section 6)
    queries/              getLinkedDevices, users for support, getEmailAddress
    ports/                SignInProvider, TokenSigner, SecretHasher, repositories, … (section 7)
  adapters/               ← ring 3
    inbound/              sign-in provider hooks, event and job handlers
    outbound/             sign-in provider (configuration + mapping), token signer, repositories
```

The file-by-file layout is in [IDENTITY-MODULE-STRUCTURE.md](IDENTITY-MODULE-STRUCTURE.md).

The sign-in provider's HTTP routes (`/api/auth/*`), cookies and bearer handling are mounted by each app (`apps/web`, `apps/backoffice`) from a configuration built in `identity/adapters/outbound`; they never reach the domain. The **request-context resolver** lives at the edge in each app and is the one place where Identity, Account and Billing meet per request (section 8.1).

---

## 4. Domain layer

### 4.1 Aggregates

| Aggregate | Identity | Holds | Invariants |
|---|---|---|---|
| **User** | `UserId`; unique on **normalised email** (parents and staff) | **Child marker** (set only by `CreateChildUser`; parent-ness is Account's role, never stored on the User, I31), **staff permissions** (a set, empty for everyone but staff and always empty for a child, I40), normalised email and **email verified** flag (parents and staff only: **a child never has an email**, I34), display name from sign-up (parents and staff), **sign-ins ended at** (set when the User signs out everywhere, resets their password or is erased; any hand-over token issued before it is refused, I41), created, erased-at. **No list of sign-in methods** (I35): each method (the provider's password and Google records, a `LinkedDevice`; a hand-over token names its children) points to its User, so linking or revoking never changes the User | One User per verified email, whatever the method (AC-A1b); an unverified email/password registration never takes over a User whose email is verified elsewhere (linking happens **only on a verified email**); a child User may hold only the sign-in method kinds the **child sign-in policy** allows (linked devices and hand-over tokens, AC-A8), checked when a method is created, against the child marker; only a system administrator changes staff permissions; there is always at least one system administrator (checked across Users by `ChangeBackOfficePermissions` under one lock, I40); an erased User has no email, no sign-in methods and no staff permissions. **Slaag's `UserId` is its own, generated by Slaag and independent of the provider** (I62): `identity.users` holds every person, children included, with the child marker and erased-at, and, for parents and staff, a **`signInProfileRef`** pointing to the provider's user record (its table renamed **`sign_in_profile`**: email, verified flag, name). The provider's IDs never leave the adapter and are never used as Slaag's ID; swapping the provider changes only that reference. Children never sign in through the provider, so they have no sign-in profile |
| **DeviceLinkCode** | `DeviceLinkCodeId`; unique on the **code hash** while live | Child `UserId`, brand, issuing parent `UserId`, code hash, issued-at, expires-at (issued + 15 min), state | Single use, one child, valid 15 minutes (AC-A9); redeemed **at most once** (conditional update: live and unexpired → Redeemed); at most **one live code per child per brand**: issuing a new one supersedes the previous (I16); a live code is **cancelled** when its child is removed from the account or the account is deleted (I36); only the brand it was issued for can redeem it (I27) |
| **LinkedDevice** *(a child's sign-in method)* | `LinkedDeviceId` (`DeviceId` in other contexts) | Child `UserId`, brand, **installation ID** (random, generated by the app or browser on first run, used only to group links and to rate-limit), device label (model or browser, from device metadata), platform (Android, web), **device public key**, linked-at, linked-by (parent `UserId`), last signed in at, state, revoked-at and by whom, revocation reason | Belongs to one child User (I18): a device used by two siblings holds two links, each with its own key, exactly as two people can each have a passkey on one phone; a revoked device can't obtain a new access token (invariant 13); revocation is final (re-linking creates a new LinkedDevice); per brand (AC-B5a: each brand has its own app) |

**SignIn** (a parent's or staff member's signed-in browser or app) is the sign-in provider's record, not a Slaag aggregate. Slaag reads one fact from it through the `SignInProvider` port (`authenticatedAt`) and writes it only through that port. The word for it in Slaag's code is **sign-in**, never "session" (glossary: a session is a prep session).

### 4.2 Value objects

| Value object | Meaning |
|---|---|
| `NormalisedEmail` | Trimmed, lower-cased email; the uniqueness key. No provider-specific rewriting (dots, `+` tags): two addresses are the same only if they normalise to the same string |
| `Principal` | What authentication proved: `{ userId, method, authenticatedAt, brandId?, signIn? }` where `signIn` (parents and staff) is `{ signInId, scope }`, the private reference to that one sign-in and its **scope** (I48), and `method` is `password` · `google` · `linkedDevice(deviceId)` · `handOver(parentUserId, issuedAt)` (a child in child mode on the parent's app, web or Android, I41); or `Anonymous`. Which app's sign-in produced it is carried in the sign-in's scope, stamped at creation, not inferred from the route used. One shape for every User; the published output of `authenticate` |
| `SignInMethodKind` | Password · Google · linked device · hand-over token (child mode on the parent's app, web and Android; stateless, I41); later kinds are added here (O-I15) |
| `ChildSignInPolicy` | Which method kinds a child User may hold. Year 1: linked devices, and hand-over tokens from a parent of their account (AC-A8, A11) |
| `LinkCode` | ~8 characters from an **unambiguous alphabet** (no 0/O, 1/I/L), shown grouped as `XXXX-XXXX`; the QR encodes a brand deep link carrying the same code. Only the hash is stored |
| `DeviceKey` | A **non-exportable key pair** created on the device at linking (Android Keystore; a non-extractable browser key). The device proves possession by signing each background sign-in; the server stores only the **public key**. Nothing the server holds could sign a child in (decided 2026-12-17, I6) |
| `AccessToken` (child) | Signed, 30-minute token from a background sign-in: child `UserId`, sign-in method reference, brand, issued-at, expires-at, key ID. Verified **without a store lookup**; refused when its brand isn't the brand of the request (I27) |
| `FreshSignIn` | A sign-in whose `authenticatedAt` is within **10 minutes** (AC-A1d), or a Google sign-in in the Android app, which always counts as fresh (I42) |
| `HandOverToken` | **Child mode, carried by the client** (AC-A11, I41): a signed token naming the account, **every Child member of the account** at the time, the brand, the issuing parent `UserId` and when it was issued; lifetime as a parent sign-in (web 30 days, **extended on each renewal**; Android none; I11, I55); re-signing never changes the original issue time. The server stores nothing about it. Child mode opens on a **profile picker**: with no child picked, the hand-over token alone reaches only the picker (the listed children's names, from Account); a child picks their name to start, gets a 30-minute child access token, can switch to a sibling or end their turn (back to the picker) at any time, and the parent leaves child mode from the picker (I55) |
| `StaffPermission` | Content curator · moderator · system administrator (AC-C35; no teacher role) |
| `RevocationReason` | Removed by parent · removed by support · child removed from account · account deleted |

### 4.3 Domain policies and rules

| Policy / rule | Decides |
|---|---|
| **Identity linking** (AC-A1b) | A Google sign-in whose email (verified by Google) matches a User attaches the Google method to that User. If that User's email was **not yet verified**, Google's sign-in verifies it and **deletes any password method on the User** (someone else may have registered the address first) (I24). An email/password registration on an email that already has a User does **not** create a second User, and the screen **never says whether the address is known**: it always answers "check your email", and the email itself says either "verify your address" or "you already have an account: sign in or reset your password" (I28). **Nothing happens until the email is proven** (I51): a password sign-up creates the User and its password, but the password **cannot sign in** until the verification link is clicked, and onboarding starts only after that. One **email-proven** step runs for each proof (the verification link keeps that password; a Google sign-in deletes the unproven password; a reset replaces it): it marks the email verified, cancels every other outstanding verification and reset link, and ends any earlier sign-ins. **A User who has Google cannot add a password:** "forgot password" for such a User sends "this address signs in with Google" instead of a reset link (I51). Never link on an unverified email |
| **Email verified** | Google's email counts as verified; email and password needs the verification link (AC-A1a). Checkout requires it (Billing's precondition, read through `isEmailVerified`) |
| **Password policy** | Minimum strength: **at least 8 characters** and not on a common-password list (I22); stored only as strong salted hashes, by the provider (AC-A1a) |
| **Sign-in rate limit** | Repeated failed sign-ins per email and per IP are slowed and then blocked for a window (AC-A1a); same for password-reset and verification requests |
| **Fresh sign-in** (AC-A1d) | Deleting the account, changing billing and removing a parent need `authenticatedAt` within 10 minutes. Re-authentication: password, or Google **forced to ask again** on the web: the request carries `prompt=login` and `max_age=0`, and is accepted only if Google's signed ID token has an `auth_time` within the last few minutes, the Google account is the one already linked to this User, and the round trip started from this same sign-in; otherwise it is refused ("We couldn't confirm it's you, please try again"), with no silent fallback (I49). Extending a sign-in (web sliding expiry) never changes `authenticatedAt`. In the **Android app, a parent signed in with Google is not asked to re-authenticate**: Google's account picker there can't be forced to ask, and the owner accepts the phone's own lock as enough (I42). There is no emailed re-authentication code |
| **Child mode** (AC-A11) | A parent's own app can be handed over to the account's children without linking. **Handing over** issues a `HandOverToken`; while the app holds it, requests are the **child's**, so parent screens and actions are refused. **Android:** the app then encrypts the parent's token with a Keystore key usable only after a biometric or screen-lock check and keeps no plain copy (I9); the hand-over token itself is kept encrypted at rest with an ordinary Keystore key. **Web:** handing over **ends that browser's parent sign-in** and replaces its cookie with the hand-over token. **Leaving** is done by the client: the app drops the hand-over token and the parent unlocks their token with **biometrics or the phone's screen lock** (Android) or **signs in again** (web) with their password or with Google. A **remembered Google account may sign the parent straight back in** without re-entering the Google password (owner's accepted risk, I50); such a sign-in's `authenticatedAt` is Google's `auth_time`, not now, so it is **never fresh** and cannot reach deleting the account, billing or removing a parent without I49's forced prompt. **On hand-over the client clears every trace of the parent:** cached parent pages and pending parent actions are dropped, other open tabs are told to switch to child mode, the back button and links to parent pages land in child mode, and an Android restart stays in child mode (the parent's token stays locked). The server is told nothing |
| **Hand-over validity** (I41) | A hand-over token renews a child access token only if: its signature and brand are valid; the child is listed in it; it was issued **after** the parent's *sign-ins ended at*; neither the parent nor the child is erased; and the issuing parent **is still a parent of that account and already was when the token was issued** (Account's membership, read at the edge; I54). Checked at each renewal (every ≤ 30 minutes) and when a prep session starts (I20). A child removed from the account, or a deleted or suspended account, is refused on every request by the resolver (membership and Access) |
| **Child-mode fallbacks** (Android) | **No secure screen lock:** the app can't create a key that needs a check, so handing over **ends the parent's sign-in** on the phone and taking it back means signing in again. **Key invalidated** (a new fingerprint or face was enrolled, which the key is set to refuse, so a child can't enrol their own) or the encrypted token lost: the parent signs in again; the old sign-in is ended when the new one starts on the same installation |
| **Switching between children** (I10) | In child mode, any of the account's children can switch to a sibling by tapping their name, **with no parent sign-in or unlock**, so siblings can share the parent's phone or browser while the parent is away (AC-A11 accepts that siblings see each other's prep). A child added to the account after child mode started appears only after the parent next enters child mode |
| **Link-code issuing** | Only for a Child member of an account where the requester is a Parent member, in the brand of the request (authorised by the actor, section 8.1); supersedes the child's previous live code |
| **Redemption** | Code hash looked up; live, unexpired and **issued for the brand of the request** (I27) → Redeemed and a LinkedDevice created in **one transaction** (I37), a deliberate exception to one aggregate per transaction: a used code with no device, or a device whose code is still live, must never exist. Both are in the `identity` schema. Expired, used, superseded or unknown codes get one neutral "code not valid" answer (AC-A12) with no hint which. Each **failed** attempt is counted in the Usage Limits module per IP address and per installation ID; while either is blocked, attempts are refused before the code is looked up (I14). The installation ID is chosen by the app, so its limit only catches honest mistypes; the IP limit is what stops guessing, and an unusual volume of failures across all addresses alerts staff through monitoring |
| **Background sign-in** (child) | The device asks for a **challenge** (random, issued by the server, single use, valid 2 minutes) and signs it with its device key; the signature verifies against the public key of a LinkedDevice that is **not revoked** → new 30-minute access token; updates last signed in at. A revoked device gets "not linked" and the app deletes that child's cached questions and unsent answers and shows the "not linked" screen (AC-A12) |
| **Child sign-in policy** | Adding a sign-in method to a child User checks `ChildSignInPolicy`; year 1 refuses anything but a linked device. A parent action is refused for any principal whose User is a child, **whatever the method** |
| **Cookies and forged requests** (I26) | Every sign-in or access-token cookie is httpOnly, Secure and **SameSite** (Lax for the parent's sign-in so links from emails work; Strict for a child's access token), scoped to the brand's own domain. Every request that changes data, cookie-authenticated or not, must come from the brand's own origin (Origin header checked); server functions accept only POST for changes |
| **Signing keys** | Access tokens and hand-over tokens are signed with a current key. After a rotation, a retired key is still accepted for **access tokens for 30 minutes** (until they expire) and for **hand-over tokens for 30 days**; each renewal returns a hand-over token re-signed with the current key, so devices in use never notice. A device in child mode unused for over 30 days after a rotation needs the parent to hand over again (I44) |
| `IdentitySettings` | Decided defaults in one place: link-code lifetime 15 min; child access-token lifetime 30 min; fresh-sign-in window 10 min; verification link 24 h; reset link 1 h; parent sign-in lifetime (web 30 days, extended on use; Android until sign-out; I11); redemption and sign-in rate limits |

### 4.4 Domain events

**Published** (contract, other contexts may subscribe):

| Event | When | Consumers |
|---|---|---|
| `UserRegistered { user, brand?, app }` | A new User is created through a sign-in (first sign-in by any method, in the parent app or the back office) | **Information only** (I52): it starts nothing, so a late or repeated event is harmless; a parent's entry into a brand is decided on sign-in by Account's `EnterBrand`. Marketing (touchpoint link, parent app only) |
| One event per kind of email, each `{ user, brand, language, … }` with brand and language taken from the request that caused it (AC-B3), so they work before any membership (I63): `EmailVerificationRequested { …, link }`; `ExistingSignInNoticeRequested` ("you already have sign-in details", I28, I47); `GoogleSignInNoticeRequested` ("this address signs in with Google", I51); `PasswordResetRequested { …, link }`; `StaffInvited { …, setPasswordLink }` for a new person and `StaffInvitedExisting` (no link) for an existing User (I43) | The sign-in provider asks for an email to be sent; a staff member is invited | Notifications only (I17). Just before sending, Notifications asks Identity whether the link is still valid and the User isn't erased, and drops it otherwise. Events with a secret are **deleted once delivered, and deleted after their last failed retry**, never parked with the link inside; the secret is never logged. Before Google opens, the client explains in the brand's language what will happen (I63) |
| `DeviceLinked { device, child, brand, linkedBy }` | A code is redeemed | Read models (support timeline, parent's device list) |
| `DeviceRevoked { device, child, brand, reason }` | A linked device is revoked | Read models; Prep (stop counting the device as active) |
| `UserErased { user }` | A User's identity data is erased | Read models that keep a user's name or email |

**Internal:** `LinkCodeIssued`, `LinkCodeRedeemed`, `StaffPermissionsChanged` (on the User; audited).

---

## 5. Lifecycles

**Device link code**
```
 Issued ──(redeemed within 15 min)──► Redeemed
    ├──(15 min pass)──────────────► Expired
    ├──(parent issues another for the same child)──► Superseded
    └──(child removed from account | account deleted)──► Cancelled
```
Codes are purged a day after they stop being live; their hashes are never reused while live.

**Linked device**
```
 Active ──(parent removes | support removes | child removed from account)──► Revoked
    └──(account deleted in this brand)──► Deleted (record removed, bare marker kept; I59)
```
While Active, the device signs the child in again in the background every ≤ 30 minutes. After revocation the device keeps working until its current token expires (**at most 30 minutes**, invariant 13), then the background sign-in fails and the app clears that child's data. Re-linking is a new code and a new LinkedDevice.

**Parent sign-in (web or Android)**
```
 Signed in (authenticatedAt) ──(re-authenticate)──► Signed in (authenticatedAt = now)
      └──(sign out | sign out everywhere | password reset | expires | User erased)──► Ended
```
Child mode is not a sign-in state: handing over issues a hand-over token to the client (on the web, ending that browser's sign-in), and the server keeps no record of it (I41).
```
```

**Staff permissions**
```
 Invited (User with permissions, email not yet verified) ──(first back-office sign-in: Google, or the set-password link)──► Active ──(permissions emptied)──► no access
```
Staff permissions are an attribute of the User, not a separate thing (I40); "invited" just means the User has permissions but hasn't signed in yet.
Back-office sign-in is refused for a User with no staff permissions. A revocation applies on the next request: the back office checks permissions on every request (low volume), unlike device tokens.

---

## 6. Application layer: use cases

One use case per operation. Each loads aggregates, calls domain behaviour, saves, and publishes events through the outbox; no business rules live here. Parent sign-in, registration, verification and password reset are **the sign-in provider's own flows**; the use cases below are what Slaag adds around them.

### 6.1 Parent sign-in (around the provider)
| Use case | Actor | Does |
|---|---|---|
| `RegisterUser(providerUser)` | Sign-in provider hook | Creates the Slaag `User` with **its own new `UserId`** and a `signInProfileRef` to the provider's record (I62); safe to run twice (an existing User for that profile counts as done), and the User and its outbox event are saved in one transaction; publishes `UserRegistered` with the app (parent app or back office) and, for the parent app, the brand of the request. It **never** creates an account: Account decides (I30) |
| `CreateChildUser()` | Account (when a parent adds a child) | Creates a User with the **child marker**, no email, no name, no staff permissions and no sign-in methods; returns its `UserId`. The child's name and profile stay in Account. Only Account calls it (I19, I34) |
| `LinkSignInMethod(user, method)` | Sign-in provider hook | Enforces the identity-linking rule (4.3): allows linking only on a verified email |
| `Reauthenticate(signIn, proof)` | Parent | Password, or Google forced to ask again → `authenticatedAt = now` on the sign-in. Not needed for a Google sign-in in the Android app (I42) |
| `HandOver(signIn)` | Parent of the account | Issues a `HandOverToken` for the account's children (from the actor); **no child is picked yet**, so the device opens on the profile picker (I55). **Web:** also ends this browser's parent sign-in and swaps its cookie for the hand-over token. **Android:** the app then locks the parent's token behind biometrics. Nothing is stored |
| `RenewHandOverAccess(handOverToken, child)` | Parent's app in child mode: when a child picks their name on the picker, and in the background while they use it | Hand-over validity rule → new 30-minute child access token for that child, and the same hand-over token **re-signed with the current key** (same children, issuer and issue time; I44) |

### 6.2 Device linking
| Use case | Actor | Does |
|---|---|---|
| `IssueLinkCode(child)` | Parent (any parent level) of the child's account, not in child mode | In one transaction holding a lock on the child's User: refuses a child marked removed; supersedes the child's live code; creates a new code (a PostgreSQL partial unique index allows **one live code per child and brand**); returns the code and the QR payload **once** (I58) |
| `RedeemLinkCode(code, installationId, deviceMetadata, deviceKey)` | Visitor (child's device or browser) | Rate limit → redemption rule (refused for a child marked removed, under the same lock) → child sign-in policy → LinkedDevice registered as the child's sign-in method with its device key → `DeviceLinked`; returns a first access token. **A retry** from the same installation with the same device key for an already-redeemed code returns that existing link and a fresh token; any other device gets the neutral answer (I58) |
| `IssueSignInChallenge(linkId)` | Child's device, in the background | Issues a random challenge **for that link** (single use, valid 2 minutes) for the next `SignInWithLinkedDevice`. The device signs one versioned format: a fixed label, then the challenge, link ID and brand, in a defined order and encoding; marking the challenge used and confirming the link isn't revoked happen in one transaction (I65) |
| `SignInWithLinkedDevice(proof)` | Child's device, in the background | Background sign-in rule (4.3) |
| `UnlinkDevice(device, reason)` | Parent of the child's account; system administrator (support) | Revoked; `DeviceRevoked` |
| `UnlinkRemovedChildDevices(ChildRemoved)` | Event handler (Account) | Under the lock on the child's User: **marks the child removed**, cancels the child's live link code and revokes every link of the child, reason "child removed from account". Idempotent: a second delivery changes nothing (I58) |
| `CancelRemovedParentCodes(ParentRemoved)` | Event handler (Account) | Cancels every live link code that parent issued in that account (reason "parent removed from account"). Devices they linked keep working (I46, I54) |

### 6.3 Staff
| Use case | Actor | Does |
|---|---|---|
| `InviteBackOfficeUser(email, permissions)` | System administrator | Finds the User with that email or **creates one** (with an unverified sign-in profile), sets their staff permissions and publishes `StaffInvited`. **A new User, or one with no sign-in method yet:** the invitation email carries a **set-password link** (single use, 7 days) that also verifies the address, and says Google with that address works too (I33). **A User who already has a password or Google** (for example a parent becoming staff): the email carries **no set-password link**, only a link to the back office and "sign in with your existing details" (I43). The back office has **no open sign-up** |
| `ChangeBackOfficePermissions(user, permissions)` | System administrator | Sets the User's staff permissions (empty removes access). **Every permission writer** (this, `InviteBackOfficeUser`, `BootstrapFirstAdministrator`, erasure) goes through one path with one lock and one audit record, so at least one **active** system administrator (signed in to the back office with a verified email; pending or expired invitations don't count) always remains (I61) |
| `AdmitBackOfficeUser(providerUser)` | Back-office sign-in provider hook | Refuses the sign-in if the User has no staff permissions or their email isn't verified (Google's counts, and so does following the set-password link). A User who already exists as a parent signs in with their existing password or Google (I43) |
| `BootstrapFirstAdministrator(email)` | Operator script (system) | Only when no **active** system administrator exists; same lock and audit as every permission writer (I61) |

### 6.4 Account erasure
| Use case | Actor | Does |
|---|---|---|
| `EraseIdentityData(AccountErasureDue { deletionId, account, brand, children, usersToErase, finalDelivery })` | Event handler; idempotent per `deletionId`; publishes `IdentityErasureCompleted { deletionId }` when its part is done (I60) | Ring-fenced to the brand being deleted (AC-A17). **Account decides who goes** (I29): Identity knows no accounts and can't ask Account (Account depends on Identity), so the event lists the account's `children` and the `usersToErase`, the members who belong to no other account or brand. Identity cancels those children's live link codes and revokes every linked device of those children **in that brand** (reason "account deleted") and sets *sign-ins ended at* for every User it erases, so their hand-over tokens stop at the next renewal. **All of the account's children's linked devices in that brand are then deleted outright**, whether or not the child survives in another brand (I59), keeping only a bare marker per deleted link (its ID and "deleted", nothing personal) so late events can't restore it; a device whose link is unknown gets "not linked" (I39; PRD AC-A17: device links removed); for each User in `usersToErase`, removes email, name and sign-in methods, ends every sign-in and publishes `UserErased`, so a later sign-up with the same identity creates a new User and account. Users not in the list keep their sign-in (AC-A17 "a fresh start") |

### 6.5 Jobs
| Use case | Actor | Does |
|---|---|---|
| `PurgeExpiredSecrets` | Scheduler, hourly | Deletes link codes a day past their expiry, expired device sign-in challenges, and expired verification and reset tokens |
| `CheckSigningKeys` | Scheduler (daily) | Rotation itself is operational: the operator updates the key set in the runtime secrets in two deploys (new key `verifyOnly`, then `current` with the old one `retiring`). This check alerts if the current key is past its rotation period, a retiring key is past its window (30 minutes for access tokens, 30 days for hand-over tokens, counted from when it stopped being current), or no key is current (I44; module-structure review finding 15) |

### 6.6 Queries
| Query | Used by | Returns |
|---|---|---|
| `authenticate(requestCredentials)` | Request-context resolver (every request) | `Principal` (section 4.2) or `Anonymous`; a child's access token is verified by **signature, purpose, brand and expiry** only, with no store lookup (I65) |
| `isEmailVerified(user)` | Billing (`StartCheckout` precondition) | Boolean |
| `getEmailAddress(user)` | Notifications (sending), Marketing (audience uploads, hashed in the adapter) | Email or none (child, erased) |
| `getLinkedDevices(children, brand)` | Parent's device list (AC-A12) | Only for children the parent actor may see. Per link: a **stable link ID** (for `UnlinkDevice`), child, label, platform, linked at, last seen, linked by (I64) |
| `isSignInMethodLive(childActor)` | Prep (starting a prep session, I20) | Takes the **whole child actor** (child, account, brand, how they got in, and for a hand-over the issuer and original issue time), so it can check the **live facts**: for a linked device, not revoked (one store lookup); for a hand-over, the parent's *sign-ins ended at*, erasure, and that the issuer and the child still belong to the account (I54, I55). The token's own claims (signature, purpose, brand, child listed, expiry) were already checked at renewal. If it can't answer, no session starts (I56) |
| Back office: user lookup by email, sign-in methods (no secrets), linked devices, staff permissions | System administrator (support) | No password hashes, credentials or tokens ever |

---

## 7. Ports (owned by the application layer)

| Port | Operations (in short) | Boundary |
|---|---|---|
| `SignInProvider` | `authenticate(cookie \| bearer, expectedScope) → { signInProfileRef, signInId, method: password \| google, scope, authenticatedAt } \| none`, where `scope` is `{ brand, app: web \| android }` or `backOffice`, **stamped by the provider instance when the sign-in is created and never changed**; a sign-in presented outside its scope returns none (I48); Identity maps `signInProfileRef` to its own `UserId`, and if no User exists for that profile yet, creates it first (the repair path, I62); `createStaffProfile(email) → signInProfileRef`; `issueSetPasswordLink(signInProfileRef)`; password reset ends every sign-in of that profile (a provider setting); `setAuthenticatedAt(signIn)`; `endSignIn(signIn)`; `endSignIns(user)`; `removeSignInMethods(user)` | Partial: the provider exposes only `UserId` and these facts (ARCHITECTURE › Boundary map) |
| `TokenSigner` | `sign(claims) → token`; `verify(token) → claims \| invalid`; key rotation | Full |
| `DeviceKeyVerifier` | `issueChallenge() → challenge`; `verify(publicKey, challenge, signature) → ok \| invalid` (challenge issued by us, unused, unexpired) | Partial |
| `SecretHasher` | `hash(secret)`, `matches(secret, hash)` for link codes: fast keyed hash, as these are short-lived and rate-limited, not passwords | Partial |
| `SecretGenerator` | Link codes from the alphabet, and device sign-in challenges | Partial: **cryptographically secure randomness only** (Node's `crypto.randomInt` / `randomBytes`), never the kernel's `RandomSource`, which is `Math.random()` for sampling and is predictable |
| `UsageLimits` | `reserve(subjects, "linkCode.failedRedemption", attemptId)` before the code lookup, for an IP subject and an installation subject together, in its own transaction committed first; `refund(attemptId)` inside the redemption transaction when the code was valid (I66; module-structure review finding 9) | Shared generic module |
| Repositories | `Users`, `DeviceLinkCodes`, `LinkedDevices`; conditional updates for redemption and background sign-in | Full |
| `EventPublisher`, `JobQueue`, `Clock` | As elsewhere | Shared |

## 8. Inbound adapters

| Inbound adapter | Driven by | Calls |
|---|---|---|
| **Sign-in provider routes** (`/api/auth/*` in `apps/web`; a separate staff instance in `apps/backoffice` with the same methods) | Parents, staff | Provider flows; hooks → 6.1, 6.3 |
| **Parent web server functions** | Parents | `Reauthenticate`, `HandOver`, `IssueLinkCode`, `UnlinkDevice`, `getLinkedDevices` |
| **Mobile API** (`/api/mobile/v1/*`) | Android app | Google ID-token sign-in and email/password sign-in returning a bearer token (TECH-STACK › *Android session model*); the same parent calls as the web; `RedeemLinkCode`, `IssueSignInChallenge`, `SignInWithLinkedDevice` (device key in the Android Keystore); `RenewHandOverAccess` for child mode |
| **Child web routes** | A child's browser | `RedeemLinkCode`, `IssueSignInChallenge`, `SignInWithLinkedDevice`, and `RenewHandOverAccess` for child mode (a non-extractable key kept by the browser for this site; the access token in an httpOnly, Secure cookie) |
| **Back-office server functions** | System administrators | 6.3, support queries, `UnlinkDevice` |
| **Event and job handlers** | Outbox, job queue | `UnlinkRemovedChildDevices`, `EraseIdentityData`, 6.5 |
| **Published interface** (in-process) | Request-context resolver, Account, Billing, Notifications, Marketing, Prep | `authenticate`, `isEmailVerified`, `getEmailAddress`, `getLinkedDevices`, `isSignInMethodLive`; `CreateChildUser` (Account only) |

### 8.0 Route policy (I53)

| Route family | Accepted credential | Request checks |
|---|---|---|
| Parent web server functions, child web routes | The brand's cookie (parent sign-in, child access token or hand-over token) | Changes only by POST; `Origin` must be the brand's own domain |
| Back-office server functions | The back-office cookie | Changes only by POST; `Origin` must be the back office's own domain |
| Mobile API (`/api/mobile/v1/*`) | A bearer token in the `Authorization` header; **cookies are ignored** | No `Origin` check (a browser never attaches the bearer token by itself) |
| Link-code redemption, sign-in challenge, background sign-in | None yet (anonymous) | Usage limits (I14); brand from the domain or app ID |
| Provider callbacks (Google redirect) and emailed links (verify, reset, set-password) | None required | Accepted only through the provider's one-time state and token checks; landing on a link changes nothing by itself |

A request carrying **both a parent and a child credential** is refused, never guessed.

### 8.1 The request-context resolver (edge, S9)

One resolver per app, run once per request before any use case. It turns credentials into an **actor** that use cases authorise:

1. **Brand** from the domain (web) or app ID (Android); unknown → rejected (AC-B2). **Language** within the brand (AC-B3).
2. **Principal** from `identity.authenticate`, passing the scope this route expects (the request's brand and app, or the back office); a sign-in from another brand, another app or the other side of the back-office boundary is refused (I48), as is a child access token or hand-over token for another brand (I27).
3. **Membership** from Account's published interface: the User's account and role in this brand (owner, parent or child) and, for a parent, the account's children. A signed-in User with **no membership yet** in this brand is not refused: the resolver gives a **no-membership** actor that can reach only onboarding and invitation acceptance, through Account's idempotent `EnterBrand(user, brand)`, which offers a pending invitation for the User's verified email or else starts onboarding of a new account, never re-attaching a deleted account's history (I52).
4. **Access** from Billing (`getSubscriptionAccess(account, brand, product)`), read live, so a suspension blocks children on the next request (AC-A15) whatever their access token says. A suspended child is still resolved, with access marked **suspended**: the only operation allowed is syncing answers from prep sessions Prep accepted before the suspension; everything else gets the friendly "suspended" answer (I57).
5. The **actor**, a plain value passed inward. Shape, replacing today's `customer` variant in `@slaag/core/shared` (I23):

```
Actor =
  | { kind: "parent", userId, accountId, brandId, owner: boolean, signInId, authenticatedAt, method: password | google, app: web | android, children: ChildId[] }   // app comes from the sign-in's stamped scope (I48); requireFreshSignIn applies I42; Reauthenticate and HandOver act on signInId
  | { kind: "child",  userId, accountId, brandId, via: SignInMethodRef }      // linkedDevice(id) | handOver(parentUserId, issuedAt) | later kinds
  | { kind: "staff",  userId, permissions }
  | { kind: "system", process }
```

The child actor is a **User** like the others; `via` is the one reference to how the child got in (today a linked device or a parent's hand-over, on either platform; later another sign-in method, O-I15), so a rule can depend on it if it ever needs to. A request carrying a hand-over token resolves to a **child** actor (`via: handOver(…)`), and a handed-over app holds no usable parent credential, so no parent use case can be reached from it (AC-A11). Use cases authorise with small shared helpers next to today's `requireCurator`: `requireParentOf(actor, child)`, `requireOwner(actor)`, `requireFreshSignIn(actor, clock)`, `requireChild(actor, child)`. Each rule lives once, next to its operation, valid for every entry point.

The staff resolver (`apps/backoffice`, today's dev-only `staffAuth` middleware) becomes: brand none, principal from the staff sign-in instance, permissions from the User → `{ kind: "staff" }`. The field is `permissions` (glossary, 2026-11-24); today's code calls it `roles` and `StaffRole`, renamed when Identity is built.

## 9. Outbound adapters

| Port | Adapter role | Current choice ([TECH-STACK.md](../TECH-STACK.md)) |
|---|---|---|
| `SignInProvider` | Self-hosted sign-in library with Google OAuth, email/password, verification, reset, rate limiting, bearer tokens | Better Auth, tables in the `identity` schema. Its own table names clash with Slaag's language (its `account` = Slaag's **sign-in method**, its `session` = Slaag's **sign-in**): they are renamed through its model-name settings to `sign_in_method` and `sign_in`. Its `user` table requires a unique email and a name (checked in its 1.7.31 source, `@better-auth/core` `db/get-tables.mjs`; its own email-less sign-ins use made-up placeholder addresses). It is renamed **`sign_in_profile`** and holds only parents and staff, with **its own ID**; `identity.users` references it through `signInProfileRef`, never the other way round, and Slaag's `UserId` is never the provider's (I62). Children never use the provider: their sign-in is Slaag's linked-device module (I34) |
| `TokenSigner` | Signed tokens with key IDs | **JWTs signed with Ed25519 (EdDSA) through the `jose` library** (I45). The private keys come from the runtime secrets, whatever the host provides: the current key and any retired keys still accepted, each with its key ID |
| `DeviceKeyVerifier` | Signature check of a device's request | Standard signature verification (e.g. ECDSA P-256, which both the Android Keystore and browsers create without exporting the private key) |
| Repositories | System of record | PostgreSQL `identity` schema, its own database role (`slaag_identity`, ARCHITECTURE › data) |
| `SecretHasher` | Keyed hash of link codes | HMAC-SHA256 from Node's built-in `crypto`, with a secret key held as a runtime secret, so a leaked database can't be used to work out codes offline |
| `SecretGenerator` | Unpredictable link codes and challenges | Node's `crypto.randomInt` / `randomBytes`; never `Math.random()` |
| `EventPublisher`, `JobQueue` | Outbox, queue | PostgreSQL outbox, pg-boss |

### 9.1 The published interface

```
authenticate(requestCredentials) → Principal
isEmailVerified(user) → boolean
getEmailAddress(user) → Email | none
getLinkedDevices(children, brand) → LinkedDeviceSummary[]
isSignInMethodLive(childActor) → boolean   (Prep, when a prep session starts; I20, I55)
createChildUser() → UserId          (Account, when a child is added; use case CreateChildUser)
```
plus the events in section 4.4. Never credentials, hashes, tokens, the provider's records or rate-limit state.

---

## 10. End-to-end flows

**Parent registers with email and password, later uses Google**
1. Parent registers on the brand's domain → provider creates the user (unverified, cannot sign in yet) → `RegisterUser` → User + `UserRegistered`. The verification link goes out (`EmailVerificationRequested` → Notifications).
2. Parent clicks the link → email-proven step → signed in; Account finds no account or invitation for the User and starts onboarding (consent, AC-A2); checkout is allowed.
3. Weeks later the parent taps "Sign in with Google" with the same address → linking rule: verified match → Google method attached to the same User; same account (AC-A1b).

**Parent links a child's phone**
1. Parent (web) picks the child → `IssueLinkCode` → code `K7QM-2XRP` and QR, valid 15 minutes.
2. On the child's phone, the brand's app creates a device key in the Keystore and scans the QR → `RedeemLinkCode` → the phone is registered as a sign-in method of the child's User → first access token.
3. Every ≤ 30 minutes the app signs the child in again in the background: it asks for a challenge (`IssueSignInChallenge`), signs it with the device key (`SignInWithLinkedDevice`) and gets a new 30-minute access token. Each request carries the token; the resolver verifies it without a store lookup and reads Access live.
4. A sibling is linked to the same phone with a second code → second LinkedDevice; the app shows both names (AC-A11).
5. The link stays working whatever happens to the parent's own sign-in (password change or reset, signing out everywhere): only unlinking, removing the child or deleting the account ends it (I46).

**Parent removes the phone**
1. `UnlinkDevice` → Revoked, `DeviceRevoked`.
2. Within 30 minutes the app's background sign-in fails with "not linked" → it deletes that child's cached questions and unsent answers and shows the "not linked" screen (AC-A12; timing I20). A session it tries to start before then is refused.

**Child on the parent's own phone**
1. Parent taps "hand over to the children" → `HandOver` → the app gets a signed hand-over token listing the account's children and opens on the **profile picker**. Nothing is stored on the server.
2. **Android:** the parent's token is encrypted with a biometric-gated Keystore key and the plain copy dropped. **Browser:** the parent's sign-in on that browser ends and its cookie is replaced by the hand-over token.
3. A child taps their own name on the picker to start (`RenewHandOverAccess` gives a child access token), and can switch to a sibling or end their turn and return to the picker at any time without the parent; every ≤ 30 minutes the app renews the child's access token from the hand-over token (`RenewHandOverAccess`), and gets the hand-over token back re-signed with the current key (I44).
4. The parent takes it back: **Android** fingerprint, face or screen lock unlocks the parent's token; **browser** signs in again. The app drops the hand-over token; the server is told nothing.
5. If the parent signs out everywhere or resets their password, *sign-ins ended at* is set and every hand-over token they issued stops at its next renewal.

**Parent deletes the account**
1. The account owner re-authenticates (password, or Google forced to ask again on the web; a Google sign-in in the Android app is not asked again, I42), types the confirmation word and confirms; Account publishes `AccountErasureDue` with the children and the Users to erase.
2. `EraseIdentityData`, within that brand only: the children's live link codes are cancelled and their linked devices **deleted** (I39); *sign-ins ended at* is set for every User erased, so any hand-over tokens stop at their next renewal; the listed Users (no other account or brand) lose email, name and sign-in methods, keep only a bare `UserId`, and `UserErased` is published. A parent who also belongs to another account or brand keeps their sign-in. Signing up again later creates a new User and account.

---

## 11. Open points

### Already decided (ARCHITECTURE.md, TECH-STACK.md)
| # | Point | Decision |
|---|---|---|
| I1 | Sign-in library | Self-hosted Better Auth; Google + email/password; automatic linking on a verified email; bearer plugin for Android |
| I2 | Children's access | Parent-issued one-time code or QR, 15 minutes, single use; a small Slaag-owned module outside the sign-in library. *Reframed 2026-12-17 (owner): a linked device is a **sign-in method of the child's User**, not a separate kind of principal; ARCHITECTURE.md and TECH-STACK.md updated* |
| I3 | Device revocation timing | 30-minute access tokens verified without a store lookup; a revoked device stops within 30 minutes (Decision Log 2026-11-16, user decision) |
| I4 | Android parent sign-in | Credential Manager → Google ID token → provider ID-token sign-in; bearer token in the Keystore |
| I5 | Who authorises | Inbound adapters authenticate; use cases authorise (2026-12-05) |
| I6 | Device key | **Non-exportable key pair** on the device (Android Keystore; a non-extractable browser key) signing each background sign-in; the server keeps only the public key (owner, 2026-12-17). Not a platform passkey: those sync to the parent's other devices and ask for a fingerprint or PIN, which a silent child sign-in must not |
| I7 | Staff Google vs parent Google | **One method, `google`** (owner, 2026-12-17): a method says how someone signed in, not what they may do. Staff rights come only from staff permissions, read only by the back office's own sign-in |
| I8 | Parent invitations and the owner flag (AC-A1c) | **Account** (owner, 2026-12-17): an invitation is about membership (account, role, 7-day expiry), so Account issues, expires and accepts it; Account accepts when the signed-in User's **verified** email matches the invited address. Identity only signs the invitee in (or registers them) and answers `isEmailVerified` and `getEmailAddress`; it stores no invitation and knows nothing of owners |
| I9 | Leaving child mode on Android (AC-A11) | **Lock the parent's token behind biometrics** (owner, 2026-12-17): in child mode the app holds only the child's credential (since I41 a stateless hand-over token) and the parent's token encrypted with a Keystore key that needs a biometric or screen-lock check; the check releases the token. Rejected: child mode held on the server and unlocked by a biometric-gated signature (more to build: key registration, challenges, enrolment changes); signing in again every time (poor for a parent handing over the phone several times a day) |
| I10 | Switching between children in child mode | **No parent sign-in or unlock** (owner, 2026-12-17): child mode covers all the account's children and a child picks their own name, so siblings can share the parent's device while the parent is away |
| I11 | How long a parent sign-in lasts | **Web: 30 days, extended on use. Android: until the parent signs out** (owner, 2026-12-17). Every sign-in of a User ends on password reset and on erasure |
| I12 | Staff sign-in methods | **As generic as possible** (owner, 2026-12-17; no Google Workspace): staff sign in to the back office with the **same methods as parents** (Google with any Google account, or email and password), through a separate sign-in instance and cookie on the back-office subdomain. Who gets in is decided only by **staff permissions**, granted by invitation to an email address and bound on the first sign-in with that address **verified**. **Staff can be parents:** one User holds both; the parent app and the back office are separate sign-ins, so a parent sign-in never carries staff rights and a back-office sign-in never acts as a parent |
| I13 | Two-step verification for staff | **Skipped for now** (owner, 2026-12-18): staff sign in with a single step, like parents. Deferred in ARCHITECTURE.md's Debt Ledger (D11); the seam is the sign-in provider, which can add an authenticator-app code later without changing Slaag's model |
| I14 | Limiting link-code attempts | **Usage Limits module** (owner, 2026-12-18): limit `linkCode.failedRedemption`, one counter per **IP address** and one per **installation ID**; **10 failed attempts in 15 minutes** blocks that subject for **1 hour**; no per-subject staff alert or flag (a child mistyping isn't an incident); an unusual volume of failures across all addresses alerts staff through monitoring (design review, 2026-12-19). IP addresses are stored only as keyed hashes and age out with the counters. With ~31⁸ possible codes and a 15-minute life, guessing a live code is impractical; *exact boundary: I66* |
| I15 | Email change, and a Google account whose email changes | Out of scope for early access; support handles it in the back office (Decision Log 2026-12-09: support functions). Revisit with the first requests (owner, 2026-12-19) |
| I16 | One live code per child, or several | One: a new code supersedes the old one. Simpler to explain and to rate-limit; two phones in a row take two codes anyway (owner, 2026-12-19) |
| I17 | Verification, reset and re-auth emails: sent by the provider or by Notifications | **Notifications**, from Identity's events, so every email follows the brand and language (AC-A27 style, AC-B6, AC-X1). The provider's own email sending stays unused (owner, 2026-12-19) |
| I18 | One device key per child link, or per installation | **Per child link**, as with passkeys: each User has their own on a shared phone. Revoking one sibling never touches the other, and a device shared by children of two accounts (rare) needs no special case (owner, 2026-12-19) |
| I19 | Do child Users need to exist in Identity at all | **Yes (owner, 2026-12-17):** a child is a full User whose sign-in methods are, for now, only linked devices. Created by Account through `createChildUser()`; *a child may have no sign-in method at all; child mode is borrowed access, not a method (I67)* |
| I20 | How quickly removing a device takes effect (AC-A12) | **Within 30 minutes, and no new prep session** (owner, 2026-12-19): requests stay verified from the 30-minute access token alone, and Prep checks `isSignInMethodLive` when a prep session **starts** (one lookup per session, not per request), so a removed device can only finish the session it is in. PRD AC-A12 reworded to match |
| I21 | Browser links that go stale (cookies cleared, old phone) | The parent's device list shows **"last seen"** (AC-A12) so the parent can remove old entries; **no automatic expiry** in early access (owner, 2026-12-19) |
| I22 | Password strength (AC-A1a) | **At least 8 characters** and not on a common-password list, checked by the sign-in provider (owner, 2026-12-19) |
| I23 | Actor shape | Separate **`parent`** (account, owner flag, last authenticated, children) and **`child`** (account, how they got in) actors replace `customer` (owner, 2026-12-19). Code follow-up when Identity is built: Content's problem reports accept a parent or child actor (today `actor.kind === "customer"`, `problem-reports.ts`) and take the account from the actor; `ActorRef` gains `parent` and `child` kinds, and stored `customer:` references are migrated (no production data yet). Also: staff `roles` / `StaffRole` renamed `permissions` (I40). Test: a parent and a child can each report problems only within their own account (review finding 20) |
| I24 | Google sign-in on an unverified email | **Deletes any password method** on that User and marks the email verified (review, 2026-12-19): stops someone taking over an account by registering the address first |
| I25 | Re-authenticating with Google | Google is **forced to ask again** and the returned sign-in time is checked; on Android, where that can't be forced, a Google-only parent uses the emailed code (review, 2026-12-19). *Changed 2026-12-19 by I42: no emailed code; an Android Google sign-in skips re-authentication*; *the proof is Google's `auth_time`, I49* |
| I26 | Forged requests | SameSite, httpOnly, Secure cookies on the brand's domain (Lax for parents, Strict for children's access tokens); the Origin header checked on every change; changes only by POST (review, 2026-12-19); *applied per route family in 8.0, I53* |
| I27 | Brand checks | A link code is redeemed only in its own brand; a child's access token or hand-over token is refused when its brand isn't the request's (review, 2026-12-19) |
| I28 | Revealing who has an account | Registration always answers "check your email"; the email says whether to verify or to sign in (review, 2026-12-19) |
| I29 | Who decides what account deletion erases | **Account**: `AccountErasureDue` lists the children and the Users with no other membership; Identity erases what it's told (review, 2026-12-19); *ordering, reservation and completion: I60* |
| I30 | What `UserRegistered` means | Only "a new User"; Account decides whether that starts onboarding, waits for an invitation, or (back office) means nothing (review, 2026-12-19); *since I52 it starts nothing: entry is decided on sign-in* |
| I31 | User kind | Only a **child marker** on the User; being a parent is Account's role (review, 2026-12-19). *Staff permissions moved onto the User by I40* |
| I32 | Child mode on web and Android | One sign-in method kind on both platforms; one `via` reference on the child actor; the session-start check covers both (review, 2026-12-19). *Since I41 that kind is the stateless hand-over token* |
| I33 | Staff with a password | No open sign-up in the back office; the invitation email carries a single-use set-password link (7 days) that also verifies the address (review, 2026-12-19) |
| I34 | Children and email; where Users are stored | **A child never has an email** (owner, 2026-12-19). So Users live in two tables: `identity.users` (every person: child marker, erased-at) and the provider's user table, renamed `sign_in_profile` (parents and staff only: email, verified flag, name). Children never sign in through the provider (their sign-in is Slaag's linked-device module), and get no placeholder emails. Rejected: children in the provider's table with placeholder addresses and a custom plugin issuing their sign-ins (every email feature must skip placeholders; upgrades touch the provider's sign-in internals; per-request lookups instead of 30-minute tokens). *Since I62 the two tables don't share an ID: Slaag's `UserId` is its own, and `identity.users` references the provider's record* |
| I35 | Does the User list its sign-in methods | **No** (owner, 2026-12-19): each method points to its User; the child policy is checked when a method is created. Two parents linking two children's devices at once never touch the same record |
| I36 | Cancelling a live link code | A **Cancelled** state: a live code is cancelled when its child is removed from the account or the account is deleted. Parents can't cancel a code themselves; issuing a new one already supersedes it (owner, 2026-12-19) |
| I37 | Redemption across two aggregates | Marking the code Redeemed and creating the LinkedDevice happen in **one database transaction**, a recorded exception to one aggregate per transaction (owner, 2026-12-19) |
| I38 | Where Android child mode lives | ~~Its own aggregate, ChildModeHandover~~ **Superseded by I41** (2026-12-19): child mode is a stateless hand-over token; nothing is stored |
| I39 | Linked devices on account deletion | Erased children's linked devices are **deleted**, not kept as revoked rows (owner, 2026-12-19; PRD AC-A17) |
| I40 | Staff permissions | **An attribute of the User**, not an aggregate (owner, 2026-12-19): a set of permissions, empty for non-staff. Inviting creates or finds the User by email and sets the permissions; there is no separate invitation record. "At least one system administrator" is checked across Users by `ChangeBackOfficePermissions` under one lock, and `BootstrapFirstAdministrator` recovers if it is ever broken |
| I41 | Child mode is stateless | **A signed hand-over token held by the client** (owner, 2026-12-19), the same on web and Android: it lists the account's children; each request carries a 30-minute child access token renewed from it for the child on screen. The server stores nothing about hand-overs, so restarts and extra servers change nothing. Cut off by a removed child or deleted account (resolver), and by the parent's *sign-ins ended at* (sign out everywhere, password reset, erasure). Leaving is done by the client. Replaces ChildModeHandover (I38) and the web child-mode flag. Given up: per-child device keys in child mode (a copied hand-over token gives child-only access until cut off); linked devices keep their keys |
| I42 | Re-authentication for Android Google sign-ins | **Skipped** (owner, 2026-12-19): in the Android app a parent signed in with Google counts as freshly signed in for deleting the account, changing billing and removing a parent. The emailed re-authentication code (`RequestReauthCode`, `ReauthCodeRequested`) is removed. Accepted risk: anyone holding the parent's unlocked phone, outside child mode, can take those actions; deleting the account still needs the typed confirmation word (AC-A17). In child mode the parent's token is locked behind biometrics (I9), so a child can't. Password parents re-enter their password; web Google sign-ins are still forced to ask again |
| I43 | Inviting someone who already has sign-in details | **No set-password link** (owner, 2026-12-19): the invitation tells them to sign in to the back office with their existing password or Google, so an invitation email can never be used to replace an existing password. The use case is named `InviteBackOfficeUser` |
| I44 | Signing-key rotation and long-lived hand-over tokens | **Re-sign on renewal, accept retired keys for 30 days** (owner, 2026-12-19): each `RenewHandOverAccess` returns the hand-over token re-signed with the current key, keeping its children, issuer and issue time; a retired key is accepted for hand-over tokens for 30 days and for access tokens for 30 minutes. A device in child mode unused for over 30 days after a rotation needs a new hand-over. Rejected: retiring the old key after 30 minutes for everything (every device in child mode would lose it at each rotation); *revised by the module-structure review (finding 15): rotation is an operational two-step key-set update (`verifyOnly` → `current`, old key `retiring`), retirement windows count from when a key stopped being current, and `RotateSigningKey` became the check `CheckSigningKeys`* |
| I45 | Technology behind `TokenSigner` | **JWTs signed with Ed25519 through `jose`** (owner, 2026-12-19); keys held as runtime secrets, with no assumption about the hosting platform. Rejected: HMAC with one shared secret (everything that checks tokens could also create them); *revised by the module-structure review (finding 15): rotation is an operational two-step key-set update (`verifyOnly` → `current`, old key `retiring`), retirement windows count from when a key stopped being current, and `RotateSigningKey` became the check `CheckSigningKeys`* |
| I46 | What can end a child's linked device | **Only three things** (owner, 2026-12-19): a parent or support unlinks it; the child is removed from the account; the account is deleted. A linked device **never** depends on any parent's sign-in: a parent changing or resetting their password, signing out everywhere, being removed from the account or being erased leaves every linked device working. A suspended account blocks the child's prep (Billing access) but never unlinks the device, so it works again as soon as access returns |
| I47 | Signing in across brands (K7, AC-B5; was O-I6) | **One shared identity, a separate sign-in per brand domain, no single sign-on for now** (owner, 2026-12-19). All brands share the `identity` schema's Users and sign-in methods; each brand runs its own sign-in-provider instance (its domain, its cookie, its Google client) over the same tables, created from the brand record, so a new brand needs no code. Google gives one account ID to every client, so a Google sign-in on brand B finds the same User; the same email and password work too. The parent signs in once per brand and subscribes there (AC-B5). A password reset or "sign out everywhere" on any brand applies to every brand (I11). Signing up on brand B with an already-registered email answers "check your email" (I28) and sends, in brand B's branding and without naming another brand (AC-B6), "you already have sign-in details, sign in with them". Rejected for now: a central sign-in domain with redirects (single sign-on); it can be added later without changing this model; *refined by the module-structure review (finding 5): one Better Auth instance per brand **and app** (web, Android), plus one for the back office, all over the same tables* |
| I48 | Where a sign-in may be used (review finding 1) | **Every sign-in is stamped at creation with its scope** (owner, 2026-12-21): brand plus app (web or Android), or the back office, by the provider instance that creates it, never changed. `authenticate` takes the scope the route expects and refuses any sign-in used outside its own (brand A on brand B, a parent cookie on the back office, a web sign-in through the Android API). The principal and parent actor carry the sign-in's private ID, method and app, so re-authentication and hand-over act on exactly that sign-in, and the I42 exception reads the app from the stamp, never from the route. Test: one staff member who is a parent on two brands; each sign-in works only in its own place |
| I49 | Proof of a fresh Google sign-in on the web (review finding 2) | **Google's `auth_time`** (owner, 2026-12-21): Slaag sends `prompt=login` and `max_age=0`, so the OpenID Connect ID token must carry `auth_time`; re-authentication counts only if `auth_time` is within the last few minutes, the Google account matches the User's linked one, and the round trip is bound to the same sign-in. Missing evidence, another Google account or a cancelled prompt is refused, never silently accepted; a parent with a password may use it instead. Sliding expiry never moves `authenticatedAt`. **First build task:** prove Better Auth passes `auth_time` through; if not, read the ID token in the Google callback. Tests: silent login, a different Google account, cancellation, the 10-minute boundary |
| I50 | Getting back from child mode (review finding 3; AC-A11) | **Android: biometrics or the phone's screen lock. Web: sign in again with password or Google, and a remembered Google account may sign the parent straight back in** (owner, 2026-12-21). Accepted risk: in a browser that remembers the parent's Google account, a child could reach parent screens; they still can't delete the account, change billing or remove a parent, because a sign-in's `authenticatedAt` comes from Google's `auth_time` and only I49's forced prompt makes it fresh. Parents who want firmer separation link the child's own device. The emailed code is gone (I42). On hand-over the client clears cached parent pages and pending parent actions, switches other tabs to child mode, sends back-button and deep-link navigation to child mode, and stays in child mode across an Android restart. Tests: another tab, browser back, a deep link, an Android restart during hand-over |
| I51 | Credentials set before the email is proven (review finding 4; AC-A1a–A1b) | **No sign-in and no onboarding until the email is proven; one email-proven step; Google users can't add a password** (owner, 2026-12-21). A password sign-up's password can't sign in until the verification link is clicked, so someone who registers another person's address can never sign in or create anything. The email-proven step (verification link, verified Google sign-in or reset) marks the email verified, keeps or deletes the unproven password as I24 says, cancels other outstanding verification and reset links and ends earlier sign-ins. A User who has Google keeps signing in with Google only: "forgot password" sends "this address signs in with Google" rather than a reset link. A password parent may still add Google (AC-A1b). Tests: password-first then Google, Google-first then a password sign-up, a late click on an old verification link, "forgot password" for a Google User |
| I52 | A parent's first visit to a brand (review finding 5; AC-A1c, A2, A17, B5) | **Decided on sign-in, not on registration** (owner, 2026-12-21). The resolver turns a signed-in User with no membership in this brand into a no-membership actor limited to onboarding and invitation acceptance; Account's idempotent `EnterBrand(user, brand)` offers a pending invitation for the verified email or starts onboarding of a new account, and never re-attaches a deleted account's history. `UserRegistered` becomes information only. Covers a staff member who becomes a parent, an existing parent arriving on another brand, and a parent returning after deleting an account. Users stay shared across brands (I47; owner reconfirmed 2026-12-21); subscriptions are per brand. Tests: staff first, invited first, an existing family on brand A starting on brand B |
| I53 | Rules per entry point (review finding 6) | **A route policy per route family** (owner, 2026-12-21), section 8.0: cookie routes need POST and their own site's `Origin`; the mobile API accepts only a bearer token, ignores cookies and needs no `Origin`; anonymous linking and sign-in rely on usage limits and the brand; provider callbacks and emailed links work only through the provider's one-time checks and change nothing on landing; a request with both parent and child credentials is refused. Tests: a legitimate Android change, a cross-site change with the parent's cookie, the Google redirect through the real routes |
| I54 | A parent removed from the account (review finding 7; AC-A1c) | **Their hand-overs stop and their unused codes are cancelled; devices they linked keep working** (owner, 2026-12-21). Hand-over validity also requires the issuing parent to be a current parent of the account who had already joined when the token was issued, checked at each renewal and at prep-session start, so removing and re-adding a parent can't revive an old hand-over. `CancelRemovedParentCodes` cancels their live codes on `ParentRemoved`. A first redemption checks the issuer the same way, because a code issued at the moment of removal can miss that clean-up (development review, finding 1). Linked devices are unaffected (I46). Tests: removal, removal and re-joining, the same parent on a second brand |
| I55 | Hand-over context and the profile picker (review finding 8; I20, I41, I44) | **Child mode opens on a profile picker; Prep checks the whole child actor** (owner, 2026-12-21). `HandOver` picks no child: the device shows the account's children and any child starts, switches or ends their turn there; the parent leaves child mode from the picker. `isSignInMethodLive` takes the whole child actor. Checks are split: the token's own claims (signature, purpose, brand, child listed, expiry) at renewal; the live facts (sign-ins ended at, erasure, issuer and child still in the account, Billing access) at renewal and at prep-session start. Web hand-over expiry slides 30 days on each renewal like a web parent sign-in; re-signing never moves the original issue time. Tests: a sibling switch, a password reset, a key rotation near day 30 |
| I56 | Unlinking while a session starts (review finding 9; AC-A12, ARCHITECTURE invariant 13) | **Accept the overlap, and define it** (owner, 2026-12-21). A start counts once Prep has saved the session; a start whose liveness check passed before an unlink committed is allowed and ends within the remaining token lifetime (≤ 30 minutes), as I20 promises. No cross-context coordination. Each start carries a client-generated ID, so a retry returns the session already started instead of starting another. If the liveness check can't be answered, no session starts ("try again"). Tests: unlink racing a token renewal, unlink racing a session start, a retry after unlink |
| I57 | Suspension versus unlinking (review finding 10; AC-A12, A15, A23) | **Different outcomes, decided by the server** (owner, 2026-12-21). *Earlier work* means answers belonging to a prep session Prep accepted before the suspension, never the device's clock. A suspended child stays resolved with access marked suspended and may only sync those answers; the app then clears cached questions. If a device is both unlinked and suspended, **unlinking wins**: that child's unsent answers and cached questions are deleted. Only an explicit server answer ("not linked" or "suspended") deletes anything on a device; a timeout or lost connection never does. An offline device keeps its cached work until it reconnects and then acts on the answer. Reactivation needs no relinking (I46). On a shared browser only the unlinked child's data is deleted. Tests: offline token expiry, reconnect, reactivation without relinking, one sibling unlinked on a shared browser |
| I58 | Link-code races (review finding 11; AC-A9–A10) | **The database enforces one live code; removal is marked under the same lock; a retried redemption is recognised** (owner, 2026-12-21). A partial unique index allows one live code per child and brand; issuing, redeeming and the child-removal cleanup all lock the child's User, and issuing and redeeming refuse a child marked removed, so a late request can't slip in after removal. A retry from the same installation and device key for a code it already redeemed returns that link and a fresh token. Duplicate `ChildRemoved` is harmless. Tests: two parents issuing at once, a new code racing a redemption, duplicate `ChildRemoved`, a lost first token |
| I59 | Device records after deleting an account on one brand (review finding 12; AC-A17, B5a) | **Delete every brand-A device record of the account's children, even for a child who survives on brand B** (owner, 2026-12-21): key, label, installation ID and last-seen go; brand B's links are untouched. An unknown link answers "not linked", exactly like a revoked one. A bare deleted-link marker (ID only) makes projections such as support's device timeline ignore late `DeviceLinked` events. Replaying the erasure changes nothing. Test: delete on brand A while the child still uses brand B, then replay |
| I60 | Keeping the erasure list correct (review finding 13; AC-A17, M7) | **Account ends memberships first, decides per person under a lock, and reserves the listed Users until erasure completes** (owner, 2026-12-21). When a deletion is due, Account ends the account's memberships, then decides `usersToErase` holding a lock per User, so two deletions at once take turns and the second includes a person the first left with nothing. Listed Users can't join anything (`EnterBrand` answers "please try again shortly") until Identity publishes `IdentityErasureCompleted { deletionId }`; signing up afterwards creates a new User with no old history. Each deletion has a stable `deletionId`, so a partly failed erasure retries safely. `finalDelivery` is a **sealed, temporary copy of the email address** for the deletion confirmation and Marketing's audience removal: deleted once the last email is sent, kept at most **30 days** (7 until 2026-12-27; NOTIFICATIONS-CONTEXT.md N26), never logged. Tests: delayed delivery, retry after partial failure, signing up again afterwards; *revised by the module-structure review (finding 8): the final-email copy is a row in `identity.pending_email_deliveries`, referenced by `deliveryId`, not carried in the event* |
| I61 | The last system administrator (review finding 14; I12, I40, I43) | **Only active administrators count; every permission writer shares one lock and audit; staff status keeps the identity** (owner, 2026-12-21). An active administrator has signed in to the back office with a verified email; pending or expired invitations never count. Inviting, changing permissions, the bootstrap script and erasure all write permissions through one path. When an account deletion lists a User who has back-office permissions, `EraseIdentityData` erases nothing of that User (email, sign-in methods and permissions stay); only their parent side ends (Account's membership, their sign-ins on that brand). Removing staff access is a separate action by an administrator. Tests: the last active administrator alongside a pending invitation, two permission changes at once |
| I62 | The provider's transaction boundary and keeping IDs apart (review finding 15) | **Steps that save separately and repair themselves; Slaag's `UserId` independent of the provider** (owner, 2026-12-21). Slaag generates its own `UserId`; parents and staff carry a `signInProfileRef` to the provider's record, and the provider's IDs never leave the adapter, so replacing the provider changes only that reference. `RegisterUser` saves the User and its outbox event in one transaction and is safe to run twice; if a provider profile has no Slaag User, the first sign-in creates it before continuing, so nobody is left half-registered. The port gains `createStaffProfile`, `issueSetPasswordLink`, and ending every sign-in on password reset. **Early build check:** whether the provider's hooks can share Slaag's transaction; if they can, use it. Tests: a failing hook, a duplicate Google callback, a reset ending sign-ins across web, Android and the back office |
| I63 | Email events (review finding 16; AC-B6, X1, X7) | **One event per kind of email; checked just before sending; secrets never linger** (owner, 2026-12-21). Kinds: verify address, already have sign-in details, signs in with Google, reset password, staff invitation with or without a set-password link. Each names the User, brand and language from the request that caused it. Notifications checks with Identity just before sending and drops expired, superseded or erased ones. Secret-carrying events are deleted once delivered or after their last failed retry, and never logged. The client explains Google sign-in in the brand's language before opening it. Tests: a retry arriving after a password reset, a brand B sign-up that mustn't reveal brand A; *revised by the module-structure review (finding 8): events carry only a `deliveryId`; the link waits encrypted in `identity.pending_email_deliveries` and Notifications collects it with `takeDelivery`* |
| I64 | The shared-device picker (review finding 17; AC-A10–A12) | **Each link keeps its own details on the device; names come only through that link's signed-in request** (owner, 2026-12-21). Per link, the device stores its link ID, the child's ID, its own device key and the child's last-seen name, so the picker shows names at once, even offline. Picking a name signs that link in (challenge and key) and then refreshes the name from Account. No request lists children by installation ID. One active child per browser: tabs share the cookie, so picking in one tab switches all tabs. If browser storage is cleared the keys are gone, the device shows "not linked", and the parent links it again; old entries stay in the device list for unlinking. `getLinkedDevices` returns a stable link ID and only the parent's own children. Tests: two siblings on one device, two unrelated families on one device |
| I65 | Challenge and token formats (review finding 18) | **The device names its link; one versioned signed format; tokens state their purpose** (owner, 2026-12-21). Each challenge is issued for one link ID. Both clients sign the same versioned byte format (label, challenge, link ID, brand), proven by shared test samples that the same server adapter accepts from Android and the browser. Consuming the challenge and checking the link happen in one transaction. Child access tokens and hand-over tokens carry a purpose claim and each check refuses the other kind; child access tokens are checked by signature, purpose, brand and expiry. Tests: concurrent reuse, expiry at 2 minutes, wrong link, wrong brand, wrong token purpose, both key-retirement windows |
| I66 | The failed-attempt boundary (review finding 19; AC-A1a) | **Ten is a hard limit** (owner, 2026-12-21). Each redemption attempt atomically reserves a slot per IP and per installation before the code is looked up, refunded if the code is right, so parallel requests can't exceed ten. A triggered block stores its own end time and lasts the full hour regardless of the 15-minute window. The client IP is Cloudflare's client-address header, trusted only because the origin accepts traffic from Cloudflare alone; otherwise the connection address. Cancelled, superseded, expired, used and wrong-brand codes all count as failures. If the counters can't be reached, redemption is refused ("try again"). Better Auth's rate limits use database storage, not instance memory, so they hold across every brand instance and the back office; verify its per-email and per-IP behaviour for sign-in, reset and verification early. Tests: ten parallel guesses, a block outlasting a window change |
| I67 | Tidy-ups (review finding 20) | (owner, 2026-12-21) A child's **sign-in method** (today only a linked device) is distinct from **borrowed access** (a parent's hand-over); a child may have neither. Lifecycles: a parent sign-in also ends on sign-out everywhere and password reset; a linked device ends either Revoked or Deleted (I59). TECH-STACK aligned with I47, I50 and I55. I23 code follow-ups listed, with the account-scoped problem-report test |

### Still open
| # | Open point | Suggested direction |
|---|---|---|
| O-I15 | Children signing in on devices the parent didn't link (later) | The model allows it: add a `SignInMethodKind` and widen `ChildSignInPolicy`. Candidates: a child username and PIN or password created by the parent, a code the child types on a school computer, or a school's sign-in. Open questions when it comes: POPIA and consent for a child credential, what the PRD's AC-A8 becomes, whether such a sign-in is per brand. |
