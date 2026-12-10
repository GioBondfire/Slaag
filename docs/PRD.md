> **APPROVED** as the Slaag year-1 PRD on 2026-11-14T00:45:29Z; revised 2026-11-16 and 2026-11-24 (see Revision History). Deep Interview: 20 rounds, 12% ambiguity.

# Slaag — Year-1 PRD (Afrikaans Test & Exam Prep for Grades 4–7)

## Metadata
- Interview ID: b7e4c2a1-5f3d-4e8a-9c61-2d0f8a7b3e15
- Rounds: 20 (plus Round 0 topology); hard cap reached
- Final Ambiguity Score: 12%
- Type: greenfield
- Generated: 2026-11-14T00:40:22Z (first version 2026-11-13 after Round 13; refined through Rounds 14–20)
- Threshold: 0.2
- Threshold Source: default
- Initial Context Summarized: no
- Status: APPROVED (2026-11-14T00:45:29Z); revised 2026-11-16 (child device linking, language-driven experience, multi-brand platform, prep strategies); revised 2026-11-24 (Account and User vocabulary, Marketing & Acquisition, partners and offers after launch, fee R149)

## Clarity Breakdown
| Dimension | Score | Weight | Weighted |
|-----------|-------|--------|----------|
| Goal Clarity | 0.90 | 0.40 | 0.360 |
| Constraint Clarity | 0.89 | 0.30 | 0.267 |
| Success Criteria | 0.83 | 0.30 | 0.249 |
| **Total Clarity** | | | **0.876** |
| **Ambiguity** | | | **0.124** |

## Topology
Confirmed in Round 0 (2026-11-10). Platform note: native store apps were first deferred, then brought into year-1 scope in Round 3; on 2026-11-16 year 1 was narrowed to the **Android app + responsive web app** (no iOS app). Cross-cutting platform requirements (language: AC-X1…X8; multi-brand: AC-B1…B8) apply to all six parts.

| Component | Status | Description | Coverage / Deferral Note |
|-----------|--------|-------------|--------------------------|
| Accounts & Billing | active | Parent sign-in, accounts with Parent and Child members, account subscription via PayFast (web-only checkout), web account and subscription management, webhook-driven billing lifecycle, school/grade/province/textbooks; partners and offers with time-limited member discounts (after launch) | AC-A1…A37 |
| Marketing & Acquisition | active | Term-based marketing campaigns, landing links and codes, touchpoint attribution, server-side ad-platform conversion and lifecycle events, customer-list audiences, ad-spend import and marketing reporting | AC-M1…M10 |
| Content & Question Bank | active | Ingestion of photographed textbook PDFs and standard documents (CAPS first) into reviewed, importance-weighted facts (verbatim + paraphrased), indexed to the textbook and cross-referenced to CAPS; curator-initiated question generation; risk-based review | AC-C1…C37 |
| Test/Exam Planner | active | Add test/exam (date + scope), parent review/edit, rule-based next-session suggestion, post-test rating and marks | AC-P1…P12 |
| Prep Session Engine | active | Full adaptive engine with every technique; strategy layer (Incremental / Standard / Last-minute) chosen by runway ratio; language-model-based grading of written answers against rubrics | AC-E1…E25 |
| Parent Oversight & Alerts | active | Email + push alerts, missed-session detection, weekly digest, per-child dashboard | AC-O1…O7 |
| Child Experience & Gamification | active | Fun, low-stress Afrikaans UX; in-app credits, levels, badges, streaks, cosmetics; parent reward goals | AC-G1…G9 |
| Schools / teachers / tutors | deferred | Group subscriptions, flipped classroom, pre/post quizzes, tutor assessment, **teaching-assistance features for teachers** | Deferred by user in Round 0 (2026-11-10): long-term opportunity, not year 1. (Schools are captured as **reference data** only; see AC-A18.) "Teacher" is reserved for this future segment; it is not a staff role (staff roles: content curator, moderator, system administrator; AC-C35). |
| English-speaking users | deferred | Expansion beyond Afrikaans communities | Deferred by user in Round 0 (2026-11-10): year 1 is 100% Afrikaans. The platform is built to support languages from day 1 (AC-X1…X8), so English can later be switched on without rework. English may launch as a **separate brand on its own domain** on the same platform. |
| Non-education extensions | deferred | Other Slaag Group businesses for Afrikaner households | Deferred by user in Round 0 (2026-11-10) |
| iOS app | deferred | Native iPhone/iPad app on the Apple App Store | Deferred by user on 2026-11-16: year 1 is the Android app + responsive web app; iPhone users use the web app |

## Goal
Slaag ("pass/succeed") is the first business of Slaag Group, a platform for Afrikaans-speaking families in South Africa. In year 1, Slaag helps parents of Grade 4–7 children prepare their children for school **tests** (small, during term) and **exams** (end of term, consolidated), replacing last-minute, stressful manual quizzing from the textbook.

A parent subscribes on the web (PayFast) and enrols up to 3 children with their school, grade, province and the textbook for each subject. The parent or child adds an upcoming test or exam with its date and scope (content-tree selection or page ranges). Slaag suggests the next prep session one at a time. An adaptive engine diagnoses gaps and drills the child towards mastery, using multiple-choice and written questions graded instantly against curator-approved model answers and marking rubrics (correct / partial / incorrect). Parents get honest visibility into planned, missed and completed sessions and readiness. Children get a fun, encouraging, gamified experience. Content is produced through an AI-drafting, teacher-review back office. Early access opens in **January 2027** and the full launch is in **February 2027**. When a test is added early enough, Slaag can offer an incremental strategy (learn and prep portion by portion, with earlier progress to the parent). The platform is language-driven (Afrikaans only in year 1, English ready) and multi-brand, so a future English offering can run under its own brand and domain on the same engine. Families are acquired through **marketing campaigns that follow the school term** (paid Meta ads, organic social media, email, community groups, media and teacher referrals), measured end to end from ad to sign-up. The platform also supports **partner organisations** (e.g. AfriForum, Solidariteit, OUTA) whose members get a discounted subscription for a fixed period through an **offer**, after which the price reverts to standard automatically; partners and offers come **after launch** and are not a key channel for the first campaign.

## Constraints
**Platform & tech**
- Two client surfaces: a **web app**, responsive for laptop and mobile browsers, and an **Android app on Google Play** with the same features for parents and children. Technology and framework choices are defined in a separate architecture document. **No iOS app in year 1**: iPhone and iPad users, parents and children alike, use the web app in their browser, which must work well on mobile and desktop.
- Push notifications to parents and children come through the Android app; parents also get email. Web-only users (e.g. iPhone) receive **email** (parents) and in-app reminders when they open the web app. **No WhatsApp.**
- Runs smoothly on 2 GB RAM Android phones (measured as in AC-G7); a 15-min session uses < 5 MB of data (AC-G8).
- **Hosting may be in South Africa or international** (no South African data-residency requirement). If personal information, including children's data, is stored or processed outside South Africa, the transfer must meet POPIA's cross-border conditions (section 72): the hosting provider is bound by adequate data-protection law (e.g. GDPR) or a binding agreement (a data processing agreement), and the privacy notice says where data is held and lists the processors.

**Accounts & billing**
- Parents sign in **only** with **Google** or **email and password**. Microsoft and Apple sign-in are not offered. **Children have no sign-in details of their own** (no social login, password or PIN). A child gets in only through a **device the parent has linked** with a one-time code or QR code.
- **Flat fee per account, up to 3 children** (Child members): **R149 per month** at launch; the amount is a config value.
- **PayFast** onsite checkout; first charge pro-rata, then recurring billing on the **2nd**; card update started from Slaag. PayFast's minimum charge is **R5**: when the pro-rata amount is below that, nothing is charged at sign-up and the first charge is the full month on the 2nd.
- **Checkout is web-only** (the "reader app" approach): the Android app shows no purchase buttons, prices or payment links.
- Lifecycle is **driven by PayFast**: its notifications (ITN) for payments and cancellations, plus Slaag's own **check of each subscription's status at PayFast** after every billing date, which is how failed collections and suspension are detected (PayFast is not relied on to notify failures; sandbox spike, 2026-12-01). The first failed collection moves an Active subscription to **Overdue**, with one email saying there was a problem and PayFast will retry; child access continues. Later failed attempts are only logged, with no email. When PayFast has paused the subscription after its final retry, Slaag sets **Suspended**: child access is blocked and the parent is emailed a deep link to reactivate. Reactivation is a **new web checkout** (card details entered again) that reactivates the subscription at PayFast. Cancellation is a **guided journey with a reason**; access continues to the end of the paid month. Suspended or cancelled accounts keep their data **12 months**, then it is deleted after a **30-day warning email**. A parent can delete the whole account themselves at any time.
- **Partners and offers** *(after launch; see AC-A28–A37)*: members of partner organisations (e.g. AfriForum, Solidariteit, OUTA) who sign up during an **offer's** sign-up window (e.g. 3 months) get a discounted fee for a fixed period (e.g. 12 months), which then **reverts automatically** to the standard fee after a notice email. Discounts don't stack. Offer prices are shown only on the web.
- Parents manage their account and subscription **on the web**: status, next billing date and amount, card update, cancel and reactivate. Slaag does not show the card on file or warn about card expiry: PayFast shares neither (its own card-update page shows the masked card).
- **POPIA**: the parent's consent for processing children's data is recorded at registration. Sharing hashed parent contact details and subscription events with ad platforms is **disclosed in the privacy notice**, with no separate consent checkbox and no opt-out (product owner decision 2026-11-24; the legal risk is accepted).

**Marketing**
- Marketing runs as **one campaign per school term**, in phases that follow the term (holiday, warm-up, base, ramp, push until the assessment deadline). Strategy and targets live in [marketing/CAMPAIGN-PLAN.md](marketing/CAMPAIGN-PLAN.md).
- **No third-party analytics or advertising tag** (e.g. Meta Pixel) on any screen. All ad-platform events are sent from Slaag's server.
- **No child data** is ever sent to an ad platform; only Parent users' hashed contact details and the account's ID.

**Content**
- Launch coverage: **Grades 4–7**, Natuurwetenskappe & Tegnologie (NS in Gr 7), Sosiale Wetenskappe (Geskiedenis + Aardrykskunde), EBW (Gr 7); the 2–3 most-used Afrikaans textbooks for each (the exact list is kept in the launch coverage table, outside this PRD); all 4 terms **by the end of 2027, released term by term** (AC-C23).
- **Source documents are typed;** textbooks are the first type. Content comes from **PDFs of phone photos** of textbook sections (no text layer), uploaded by Slaag content staff in a web-only back office.
- **Facts are the base layer.** OCR + AI break each page into small, typed **facts**, each stored **verbatim** with **1–2 linked paraphrased statements** as a buffer against copyright issues. Questions are built from facts, mastery is tracked per fact, and page ranges resolve to facts. Every fact carries an **importance tier and weight** (Core / Supporting / Peripheral) and **typed links** to related facts, so prep concentrates on what tests are most likely to ask, above all the explicit keywords defined in the margins.
- **Dual indexing:** every fact is indexed to the **textbook's own index** (term, topic, subtopic, page), which is the **primary** structure used in the day-to-day experience, and cross-referenced to a **standard** (CAPS first). Questions are generally textbook-specific.
- **Two review gates:** every fact is reviewed (Gate 1) by an independent AI check or a content curator (AC-C34); question review is risk-based (Gate 2).
- **Question generation is curator-initiated,** with default options the curator can override, and can be repeated ("generate more questions").
- A preloaded list of **~2,000 schools**, with each school's province, is **imported once** from the owner's spreadsheet and then maintained as reference data. Choosing a school is **required**: Slaag plans to approach schools later.

**Engine**
- **All** techniques in the first release. Adaptive Learning (paradigm), Knowledge Tracing (learner model) and Spaced Retrieval (reinforcement) are kept distinct.
- Each test or exam stands alone: mastery is tracked per assessment. Marks tune per-child engine behaviour only.
- **Language-model-based grader** for written answers: every answer goes **straight to a language-model evaluation** against the question's curator-approved rubric (no keyword or similarity pre-check). The model judges **each key point** of the rubric and reports how confident it is; when a required point is uncertain or confidence is below a configurable threshold, a second, more capable language model re-assesses it. The rubric's rules then decide the mark. Every answer is marked **correct**, **partial** or **incorrect**. It tolerates children's Afrikaans spelling slips and has a per-session cost cap.
- **Prep strategies:** a pluggable strategy layer picks how to prepare from an internal **runway ratio** (prep days remaining ÷ difficulty-weighted scope size). Launch strategies are **Incremental** (plenty of time: learn and prep portion by portion, with progress after each portion and a final interleaved review), **Standard** (full-scope diagnostic + adaptive plan) and **Last-minute**. Slaag suggests the strategy; **the parent or the child** can switch it. Cut-offs and portion sizes are settings, tuned per child from outcomes. In year 1, "learn" means studying the child's own textbook pages; Slaag does not teach content.

**Language**
- The whole experience, from social-media ad and landing page through sign-up to ongoing use, emails and support, is driven by a **language setting**; no user-facing text is hard-coded.
- Year 1 ships **Afrikaans only**. English is supported by the platform but **switched off** by a configuration flag.
- Language is decided in this order: **explicit parent choice → entry point (landing link / landing-page path such as `/af` vs `/en`, or a landing-link tag) → default Afrikaans**. It carries through the funnel and is saved on the account at registration.
- **One language per account within each brand**, set by the parent and used by the children; the parent can change it in settings.
- Content is **tagged by language**. English content would be a separate content set built from English textbooks, not machine-translated.
- Third-party screens (PayFast payment window; Google sign-in) may appear in English; Slaag keeps these steps short and explains them in Afrikaans around them.

**Multi-brand**
- **One platform, several brands.** A brand is a **configuration record**, not separate code: name, logo, colours, mascot and tone, domain(s), email sender and domain, app store listings and app IDs, OAuth app registrations, push settings, **PayFast merchant account**, legal pages, and allowed languages plus default.
- Slaag is brand #1 (Afrikaans). A future English brand would be brand #2 on its own domain.
- **Brand is decided by where the user arrives** (the domain, or which app). Language is then chosen within that brand. Brand and language are separate settings.
- **A separate Android app per brand**, built from the same codebase with different branding and IDs.
- **One parent sign-in works across brands.** The parent's User identity and the account's members are shared; subscriptions, billing, emails, support and the look and feel are **per brand**. An account uses each brand only under that brand's look and domain.
- **Shared behind the scenes:** engine, content back office and infrastructure. Content sets are tagged by language and can be offered by any brand that allows that language.
- **Year 1:** only the Slaag brand exists, but no code may assume "Slaag". Adding a brand requires configuration plus building its apps, with no other code changes.

**Delivery**
- **Early access: January 2027** (public and paid, for the textbooks already loaded). **Full launch: February 2027** (all Term 1 launch textbooks). There is no closed pilot: early access is the first real use (AC-L1).

## Non-Goals (Year 1)
- Schools as customers, group subscriptions, teachers in the classroom, tutors.
- English switched on for users (the platform supports it from day 1, but it stays off in year 1).
- Non-education Slaag Group products.
- Wiskunde, home and additional language subjects, Lewensvaardigheid/LO.
- WhatsApp notifications.
- In-app purchases through Google Play billing.
- An iOS app (iPhone/iPad users use the web app).
- Persistent cross-assessment mastery.
- Multi-slot study plans or parent-defined study windows.
- Real-world prizes, vouchers or a credit shop.
- More than 3 children per subscription.
- Province-specific behaviour (content, calendar). Province is stored for reporting only (assumed; see open assumptions).

## Acceptance Criteria

> **Staging and deferrals:** these criteria describe the full product. Which capabilities ship in January 2027 early access, by the February 2027 full launch, or later (deferred with revisit triggers) is defined in the architecture document: [v1 Scope & Staging](logical-design/ARCHITECTURE.md#v1-scope--staging) and the [Debt Ledger](logical-design/ARCHITECTURE.md#debt-ledger). Criteria affected by a deferral carry a *Staging* note. Where the two differ on timing, the architecture document wins; the requirement itself stays here.

### Accounts & Billing

> **Terms (2026-11-24):** an **Account** is the customer (its holder is an individual today, possibly a company later). **Users** are people; they belong to an account as **members** with a role: **Parent** (manages and pays) or **Child** (the learner, no sign-in details). "Parent" and "child" below mean those roles.
- [ ] AC-A1: A parent can register and sign in only with **Google** or with **email and password**. No other sign-in methods are offered.
- [ ] AC-A1a: Email-and-password registration requires email verification before the account can subscribe, a minimum password strength, and a self-service "forgot password" reset by emailed link. Repeated failed sign-ins are rate-limited. Passwords are stored only as strong salted hashes.
- [ ] AC-A1b: A parent who registered with email and password can later sign in with Google using the same verified email address (and the reverse), and ends up in the same account rather than a duplicate. Linking is **automatic, but only on a verified email** (Google's email counts as verified; email and password needs the verification link).
- [ ] AC-A1c: **Two parent levels, from the start.** The **account owner** (the parent who registered and pays) alone can check out, update the card, cancel and reactivate, delete the account, and invite or remove other parents. **Other parents** can do everything else: children, tests, linking and revoking devices, alerts and reward goals. The owner invites a second parent by email; the invitee follows the link, signs in with Google or email and password, and joins as a parent. Invitations expire after **7 days**.
- [ ] AC-A1d: **Re-authentication** within the last 10 minutes is required to delete the account, change billing, or remove a parent.
- [ ] AC-A2: Registration records the parent's POPIA consent for processing their children's data (timestamped). The **terms and conditions** state that children's prep answers are sent to **third-party AI models** to be marked. *(Further consent rules, such as guardian confirmation, consent scope, withdrawal, provider retention and redaction, are deferred by the owner, 2026-12-10.)*
- [ ] AC-A3: Checkout uses PayFast onsite payment; the first charge is pro-rata to the 2nd of the next month, and recurring charges run on the 2nd. **Paid-through rule:** a collection on the 2nd pays up to and including the 1st of the next month; a pro-rata first charge also pays up to the 1st; an R0 start is paid through the day before its first collection. "The end of the paid month" elsewhere means this paid-through date.
- [ ] AC-A4: A parent can start a card update from Slaag, which completes on PayFast.
- [ ] AC-A5: A parent with an active subscription can add up to 3 children (Child members) to the account; a 4th is blocked with a clear message.
- [ ] AC-A6: Creating a child requires only a short name (typically the first name), used to identify the child in reports; grade (4–7) and the child's school (with its province, AC-A18) are captured during child setup.
- [ ] AC-A7: For each subject, the parent can confirm the textbook and turn the subject on, now or later. Subjects without a confirmed textbook stay inactive.
- [ ] AC-A8: Children (Child members) have no sign-in details: no Google sign-in, email/password, username/password or PIN. A child can use Slaag only on a device the parent has linked, or through the parent's own signed-in app (AC-A11).
- [ ] AC-A9: From the web app or phone app, the parent picks a child and taps "Link a device". Slaag shows a one-time **code (~8 characters) and a QR code**, valid **once**, for **that child only**, expiring after **15 minutes**.
- [ ] AC-A10: Entering the code or scanning the QR on the child's Android app or web browser adds that child's profile to the device. It stays signed in until the parent removes the device, and later sessions open straight into the child's profile.
- [ ] AC-A11: When 2 or more children are linked to one device, the app shows their names and the child taps their own, with no password. On the parent's own phone, the parent can switch to a child profile without linking; getting back to parent screens needs the parent to sign in again or use the phone's biometrics; **in a browser, signing in again** (password, or a fresh code by email). Child profiles never reach parent screens or actions (account, billing, linking or removing devices, deleting, editing other children). Siblings on a shared device can open each other's profiles and see each other's prep; this is accepted.
- [ ] AC-A12: The parent can see each child's linked devices (or browsers) and remove any of them; removal takes effect on the device's next request, which also **deletes that child's cached questions and unsent answers** on the device and shows a "not linked" screen. Web links apply only to that browser on that device. Expired, used or wrong codes are rejected with a friendly message. No email-link login exists.
- [ ] AC-A13: The Android app contains no purchase buttons, prices or payment links. An app user without an active subscription sees a neutral "account not active" message.
- [ ] AC-A14: After each billing date, Slaag checks every subscription's status at PayFast (daily while Overdue). If the collection was not made and the subscription is still active at PayFast, and the subscription is **Active** locally, it is the **first failure**: Slaag sets **Overdue** and emails the parent **once** that there was a problem with the payment and that it will be retried a few times. Child access continues while Overdue. The overdue email may go out up to a day after the failed attempt.
- [ ] AC-A15: If the subscription is already **Overdue** and a later check still finds no collection while PayFast reports it active, this is logged with **no email**. If PayFast reports the subscription **paused** (its final retry failed), Slaag sets **Suspended**, blocks all child access on every linked device with a friendly message, and emails the parent **once** with a **deep link** to reactivate. The parent never receives more than one overdue email and one suspension email per billing failure episode. A successful payment while Overdue (a payment notification, or a check showing the collection was made) returns the subscription to Active with no further email. Answers a child gave **before** the suspension are still accepted when the device syncs; cached questions are cleared; reactivation restores everything (AC-A23).
- [ ] AC-A16: A suspended or cancelled account's data is kept for 12 months. A warning email goes out 30 days before, and the account is then **pseudonymised** exactly as a deletion (AC-A17). ***Staging:** the automated 12-month deletion job and its 30-day warning are deferred after v1 (D4); retention dates are recorded from day 1. See [Architecture → Debt Ledger](logical-design/ARCHITECTURE.md#debt-ledger).*
- [ ] AC-A17: **Deleting an account is not cancelling.** Cancelling (AC-A22) keeps access until the end of the paid month. **Deleting** is a separate action in settings, confirmed by re-authenticating (password or a fresh sign-in code) and typing a confirmation word, with no undo. It is **ring-fenced to the brand** the parent is using: other brands' memberships are untouched.
  - **At once:** the account is marked **for deletion**; every subscription of that brand is cancelled at PayFast (mandates ended first, so no further charge) and child access ends; all linked devices are revoked; queued outgoing events for the account are dropped, apart from the cancellation; the parent sees that the account is being deleted and gets a confirmation email.
  - **Pseudonymised, not erased:** personal details (names, email addresses, sign-in links, device links, free-text school names, the text of written answers) are removed or replaced, and the remaining records are kept under a pseudonymous ID for **5 years**, then deleted. Users are removed from every ad-platform audience within 24 hours (AC-M7). Backups age out within 35 days.
  - **A fresh start:** the parent's sign-in (email or social identity) is detached from the deleted account. Signing up again later with the same identity creates a **new account**, with no link to the old one. A parent who still belongs to another account or brand keeps their sign-in for it.
  - **If a step fails:** ending a mandate is retried for about 24 hours, then flagged to staff to end it in PayFast within 2 working days; audience removal is retried daily and flagged after 3 days. The account shows as **deletion pending** in the back office until every step is done, and the parent then gets a "your account has been deleted" email.
  - **Inactivity clock (AC-A16):** reactivating a subscription stops it; a later suspension or cancellation starts a new 12-month clock.
- [ ] AC-A18: When enrolling a child, the parent **must** choose the child's school: they first pick the **province**, then search a list of about 2,000 preloaded schools limited to that province. The province is stored from this choice and isn't asked for separately.
- [ ] AC-A19: If the school isn't listed, the parent chooses **Other** and enters the school's name (the province is already chosen). It is saved on the child's profile and queued for staff to consider adding to the list.
- [ ] AC-A20: Province is stored for reporting and does not change content, scheduling or term dates at launch.
- [ ] AC-A21: The parent web app has an **Account & subscription** page showing plan, status (Active / Overdue / Suspended / Cancelling / Cancelled), next billing date and amount, plus actions: update card, cancel, reactivate. The card on file is not shown (PayFast does not share it).
- [ ] AC-A22: **Cancellation journey:** the parent confirms their intent, picks a reason (**not being used**, **not getting the benefit I expected**, **can't afford it**, **other** with free text), and confirms. Slaag cancels the subscription at PayFast, sets it to **Cancelling** until its paid-through date (AC-A3) and then **Cancelled**; cancelling while **Overdue or Suspended** makes it **Cancelled** at once, since the current month wasn't paid; and emails a confirmation. The reason is stored for reporting.
- [ ] AC-A23: **Reactivation:** from the Suspended email deep link, or from the account page when Suspended or Cancelled, the parent signs in on the web and goes through a **new PayFast checkout**, entering card details again. On success, the subscription is active again at PayFast, Slaag sets it to **Active**, child access resumes on the existing linked devices, and all data is restored.
- [ ] AC-A24: ~~Card-expiry email~~ **Withdrawn 2026-12-02:** PayFast gives no card-expiry signal (sandbox spike). The account page always offers "update card" while a subscription is live (AC-A4).
- [ ] AC-A25: ~~"Card expiring soon" notice~~ **Withdrawn 2026-12-02** (see AC-A24).
- [ ] AC-A26: PayFast webhooks are checked for authenticity (signature and source checks) and processed idempotently; repeated or out-of-order callbacks never move a subscription to the wrong status. Every status change is logged with its triggering event.
- [ ] AC-A27: All subscription emails (overdue, suspended, reactivated, cancellation confirmation, fee changing, refund issued) follow the account's brand and language.
- [ ] AC-A38: **Cooling-off:** within 7 days of a subscription's **activation**, the parent can ask support for a full refund (for an R0 start, of the first real collection). A system administrator refunds the charge and records it in Slaag; the subscription is cancelled at once, child access ends, and the parent is emailed a confirmation. Other refunds are at staff discretion and are recorded the same way.
- [ ] AC-A39: **Standard fee change:** when the standard fee changes, every subscription on the standard fee moves to the new fee from a billing date at least **30 days** after Slaag emails the parent the new amount and its start date; the account page shows the same notice. Slaag changes the recurring amount at PayFast, confirms it, and flags any failure to staff before that billing date.
- [ ] AC-A40: **Cancellation and resuming:** cancelling stops billing at PayFast immediately; access continues to the end of the paid month. While Cancelling, the parent can resume through a new web checkout; nothing is charged for the month already paid and billing restarts on the next 2nd. Reactivation after suspension or cancellation starts a new pro-rata period; missed months are not charged.
- [ ] AC-A41: **More than one product (future):** an account can hold a subscription per product under a brand. All of an account's subscriptions under one brand are collected in **one** PayFast charge on the 2nd, with one card, and each subscription is shown separately on the Account & subscription page. A product added mid-month is free until the next 2nd and is then included in the monthly charge. Once-off purchases always go through their own checkout (no stored-card payments). Year 1 sells one product per brand. ***Staging:** selling a second product is deferred (D9).*

#### Partners and offers
> ***Staging:** partners and offers (AC-A28–A37) move **after launch** (D8, 2026-11-24): partners are not a key channel for the first marketing campaign and Term 1 runs with no offer. Landing links and codes (AC-M2) ship by launch. Revisit trigger: first partner agreement signed, or a decision to run an offer. See [Architecture → Debt Ledger](logical-design/ARCHITECTURE.md#debt-ledger). Partners and landing links belong to Marketing; offers, discounts and fee reversion belong to Billing.*

- [ ] AC-A28: Staff manage **partners** in the back office: civic society organisations such as AfriForum, Solidariteit and OUTA. Each partner has a name, logo, a recorded permission to use its name and logo, contact details, and an optional membership-number format for validation. A partner belongs to a brand; a partner is not a brand.
- [ ] AC-A29: Staff create **offers**, optionally for a partner. Each has a name, a **sign-up window** (start and end date, e.g. 3 months), a **discount** (a percentage or a fixed rand amount off the standard fee), a **discount period** in months (e.g. 12), an optional sign-up cap and terms text, and is reached through its own landing link and code (AC-M2). A partner can have several offers over time. Staff can pause or end an offer early; that only stops new sign-ups.
- [ ] AC-A30: A partner offer has a co-branded **landing page** in the brand's language, with its own landing link and QR code for the partner's newsletters, emails, social media and events. Members can also enter the **code** at web checkout. The arrival is recorded as a touchpoint and attributed to the sign-up (AC-M3, M4).
- [ ] AC-A31: **Membership check (year 1):** during sign-up, the parent confirms they are a member of the partner and enters their membership number (checked against the partner's format, if set). Staff can export an offer's sign-ups with membership numbers for the partner to verify. If a number is confirmed invalid, staff can remove the discount; the parent is emailed and the standard fee applies from the next billing date.
- [ ] AC-A32: **The discount is locked in at sign-up** as a **fixed discounted price** for the discount period (e.g. R99 per month for 6 months), unaffected by standard fee changes during it. An account that subscribes during the window keeps the discount for the full discount period, even after the offer ends. The period starts from the first charge, and the pro-rata first charge is also discounted. Checkout and the account page show the discounted fee, the standard fee, and the date the discount ends.
- [ ] AC-A33: **Automatic reversion:** when the discount period ends, the subscription fee reverts to the standard fee then in force, with no action by the parent. Slaag emails the parent **30 days before** with the new amount and its start date, and shows the same notice on the account page. Slaag changes the recurring amount at PayFast, confirms it, and flags any failure to staff before the next billing date.
- [ ] AC-A34: **One discount per subscription:** offer discounts don't stack with each other, and an account can use an offer discount **once per product per brand**. If a discounted subscription is suspended or cancelled and then reactivated within the discount period, the discount applies for the months that remain. After the period ends, reactivation is at the standard fee.
- [ ] AC-A35: **Partner reporting:** per partner and offer, staff see landing-page visits, sign-ups, conversion, active discounted subscriptions, upcoming and completed reversions, cancellations around reversion, and revenue. Reports can be exported to share with partners and to calculate any commission or revenue share, whose terms are agreed outside the product.
- [ ] AC-A36: Offer landing pages, prices and offers appear only on the web, in line with web-only checkout; the Android app shows no prices or offers. Landing pages and emails follow the brand and language rules (AC-X, AC-B).
- [ ] AC-A37: Every discount applied, removed or expired, and every fee change, is recorded in the subscription's history with the offer and the reason.

### Marketing & Acquisition
> Added 2026-11-24. Design: [Architecture → Marketing](logical-design/ARCHITECTURE.md#marketing-campaigns-attribution-and-ad-platforms). AC-M1, M3–M8 are needed before the first marketing campaign (target 5 January 2027); AC-M2 by launch; AC-M9 may run as a script until built.

- [ ] AC-M1: Staff record a **marketing campaign** per brand and school term with its phases (holiday, warm-up, base, ramp, push), the date range and planned budget of each phase, key messages and channels.
- [ ] AC-M2: Staff create **landing links** for a campaign (and, after launch, a partner or offer): a tagged URL, an optional short code and a QR code. A published landing link never changes meaning.
- [ ] AC-M3: Every arrival on a landing page records a **touchpoint**: landing link or tracking tags, the ad click ID if present, the page and the time. It is captured by Slaag itself, with no third-party tag, and linked to the brand membership at registration.
- [ ] AC-M4: A **sign-up** is the **activation of a new subscription**, whether its first charge was pro-rata or R0.00 (an R0 start happens less than a day before the billing date, so the full month is collected within about a day). Reactivations and resuming while cancelling are never sign-ups. If the first real collection after an R0 start fails, the normal Overdue path applies and the sign-up stays counted; the weekly report (AC-M10) shows **activated, never paid** separately. Each sign-up is attributed to its touchpoints, so sign-ups can be counted by campaign, phase, channel and ad. **Attribution rule:** credit goes to the **last touchpoint with campaign tags or an ad click ID in the 30 days before registration**; plain direct visits don't take credit from a tagged one, and with no tagged touch the sign-up is **direct / unknown**. Only touchpoints from the browser or device where the parent registered are linked (other devices are not, which is accepted). A parent who deleted their account and signs up again is a new sign-up.
- [ ] AC-M5: Billing publishes `CheckoutStarted`, `SubscriptionStarted` (once per subscription), `SubscriptionCancelled`, `SubscriptionSuspended` and `SubscriptionReactivated`. A reactivation is never counted as a new sign-up.
- [ ] AC-M6: For every account, Slaag sends these to the ad platform (Meta Conversions API) **from its server**: `InitiateCheckout` on checkout started, `Subscribe` on subscription started, with the **monthly fee** as its value (not the pro-rata or R0 first charge) and the currency, and custom `SubscriptionCancelled`, `SubscriptionSuspended` and `SubscriptionReactivated`. Each event is sent once (retries de-duplicated) and carries only: each Parent user's hashed email, the account ID (as the platform's external ID), the ad click ID if there was one, and the **IP address and user agent of the parent's own browser request** that caused the event (starting checkout, completing sign-up); never child data. Events with no browser request behind them (a suspension, a cancellation processed by PayFast, a reactivation by a billing job) and events with no ad touchpoint are still sent, without the missing fields. IP address and user agent are kept with the outgoing event for **30 days**, then cleared.
- [ ] AC-M7: Daily, Slaag uploads the hashed email of **every Parent user** on each account to ad-platform customer lists by subscription status: **active** (including Overdue), **cancelled** (including Cancelling, so they're excluded from sign-up ads and can be targeted for win-back) and **suspended**. Account deletion removes those users within 24 hours.
- [ ] AC-M8: The privacy notice explains what is shared with ad platforms (hashed Parent-user contact details, subscription events, and the IP address and user agent of the parent's browser request), with whom and why. There is no separate consent checkbox and no opt-out in settings (decision 2026-11-24).
- [ ] AC-M9: Ad spend and results per ad per day are imported from the ad platform's Marketing API (the previous 7 days re-imported daily to absorb corrections). ***Staging:** a weekly script before the first campaign; the automated daily import by full launch.*
- [ ] AC-M10: Staff see a weekly marketing report: spend, sign-ups and cost per sign-up by campaign, phase, channel and ad; landing-page conversion; checkout drop-off (checkout started without a sign-up); tests with at least one completed session; month-2 renewal (information only); sign-ups **activated, never paid** (AC-M4).

### Content & Question Bank

#### Textbooks & upload
- [ ] AC-C1: Source documents have a **type**; "textbook" is the first. A textbook record holds title, **series**, edition/ISBN, grade, subject, language and cover image. A **series** is a named series of textbooks as parents know it (e.g. Platinum, Kollig, Via Afrika); every textbook belongs to one, and back-office lists can be filtered by series. The publisher is not recorded. A textbook covers all its editions; parents never choose an edition, and a materially different edition is registered as a separate textbook. Every source is marked **open** or **closed** (copyrighted).
- [ ] AC-C2: The curator uploads a photo PDF of the textbook's **table of contents**. Slaag proposes the textbook's **index tree** (term > topic > subtopic, with page ranges) and a suggested **mapping to the standard(s)** it follows (CAPS first) for each node, down to each standard's mapping depth; a person confirms or corrects it once. Uploads don't wait for this: pages are read and extracted before the tree is confirmed, and facts can be approved and go live (found by page range) before it is. Once the tree is confirmed, or later corrected, pages and their facts' anchors are placed in it automatically, splitting a page where a subtopic heading starts mid-page; unclear cases go to a curator.
- [ ] AC-C3: The curator uploads **PDFs of phone photos** (no text layer) and tags each upload with **grade** and **textbook**, plus optional **section and page range(s)** and an optional **edition label** (staff only; parents never choose an edition). Parents' page ranges refer to the textbook's main edition. Pages are placed in the textbook's index tree automatically. Reading, quality checks, extraction and matching to existing facts run **automatically** after upload, up to Gate 1.
- [ ] AC-C4: Each page is read by OCR (Afrikaans and English) and kept linked to its page image. Pages that read poorly (blur, skew, glare, cut-off text) are **flagged for re-photographing**. A photo of two facing pages is split into two pages; a page whose printed page number can't be read goes to a curator to assign it. A fact may run across two consecutive pages.
- [ ] AC-C5: **Re-uploading a page replaces it entirely.** Facts from the old version keep their IDs: each of their anchors is matched to the new page version and confirmed in a lightweight review (AC-C29). A fact whose statement changes goes back through full Gate 1, and questions built on it go back through Gate 2.
- [ ] AC-C6: Each textbook shows coverage in the back office: pages uploaded, flagged, extracted, facts approved, and questions generated and live. ***Staging:** v1 shows a table of counts per textbook; the full coverage dashboard is deferred (D7). See [Architecture → Debt Ledger](logical-design/ARCHITECTURE.md#debt-ledger).*

#### Facts
- [ ] AC-C7: AI extracts **fact candidates** (they become facts only when approved at Gate 1): short, self-contained statements, one idea each, **verbatim** in the textbook's wording. Each has a **type** (definition, fact, list item, process step, cause and effect, date or event, diagram/table label), **key terms** (bold or keyword terms flagged), its **source** (textbook, page, area of the page image), the **textbook index** (term, topic, subtopic, page), the **CAPS cross-reference**, its **position type on the page** (margin keyword/definition box, body text, heading, summary or "remember" box, caption, example or enrichment box, activity), and **links** to related facts.
- [ ] AC-C8: For each verbatim fact, AI generates **1–2 linked paraphrased statements** with the same meaning in different words, keeping the textbook's key terms intact.
- [ ] AC-C9: Diagrams, tables, graphs and photos are cropped and stored as **exhibits** linked to the facts they illustrate (they are not facts). Each exhibit has a **type**: diagram, table, chart/graph, map, photo, illustration, timeline or other. Exhibits from **closed** sources are never shown to learners; staff can upload an **open alternative** (Slaag's own version) linked to the original exhibit, versioned and reviewed. ***Staging:** exhibits are extracted and linked in v1; "label the diagram" questions are deferred (D3). See [Architecture → Debt Ledger](logical-design/ARCHITECTURE.md#debt-ledger).*
- [ ] AC-C10: **Gate 1:** every fact candidate and its paraphrases are reviewed next to the page photo, by an **independent AI check** (year-1 default) or a curator (when curator review is switched on for the textbook or subject; AC-C34). For each one, they approve it as a new fact, accept the proposed match to an existing fact (re-anchoring or an additional anchor, AC-C29), combine it with other candidates, edit it or reject it. Approved facts can later be edited, merged or split. Curators also confirm or change importance and links (AC-C25–C28). Only approved facts can be used to generate questions, and each approved fact or question goes **live as soon as it is approved** (AC-C20).

#### Fact importance & relationships
- [ ] AC-C25: Every fact has an **importance tier** on each of its anchors (AC-C29): **Core** (must know; likely to be tested), **Supporting** (useful detail) or **Peripheral** (very unlikely to need memorising), plus a numeric **weight** within its tier, for fine ranking.
- [ ] AC-C26: During extraction, AI **proposes** each anchor's tier and weight from textbook signals, and records the signal used:
  - **explicit keywords and definitions in the side margins** (keyword boxes) → **Core, highest weight**
  - bold or highlighted terms, headings, summary or "remember" boxes, and facts covered by end-of-chapter questions → Core or Supporting
  - ordinary body text → Supporting
  - examples, anecdotes, "did you know" and enrichment boxes → Peripheral
- [ ] AC-C27: Facts are linked with **typed relationships**:
  - **elaborates**: a fact that adds detail to the concept stated in a keyword fact links to that keyword fact. Links describe the knowledge and hold in every source; body text repeating a margin keyword is the signal extraction uses to propose this link
  - **part of**: the steps of a process or the items of a list
  - **related**

  The keyword fact stays the main reference; elaborating facts get their own tier, usually lower. There is no "duplicates" link: where the same knowledge is restated (on the same page, another page or another source), it is **one fact with several anchors** (AC-C29).
- [ ] AC-C28: Curators can adjust tier, weight and links per fact at Gate 1, and curators can bulk-adjust them for a whole index node (e.g. mark an enrichment section Peripheral). Changes are versioned and take effect in prep plans from the next session. ***Staging:** per-fact edits are in v1; bulk adjustment per index node is deferred (D6). See [Architecture → Debt Ledger](logical-design/ARCHITECTURE.md#debt-ledger).*
- [ ] AC-C11: A test scope given as page ranges or index-tree selections resolves to the approved facts **anchored** on those pages or nodes.
- [ ] AC-C29: **A fact can appear in more than one source.** Each place it appears is a **source anchor**: the source document with its metadata, page, section and page area, with the verbatim text there, its index and CAPS references, position type, and its own importance tier and weight. The fact holds one canonical statement and its paraphrases. Fact IDs survive re-uploads and additional sources (re-anchoring, lightweight review). Merging or splitting facts creates new fact IDs, keeps the link to the old ones, and **carries mastery over**: split facts inherit the original's mastery; a merged fact takes the lower of the merged facts' mastery. A merged fact keeps the anchors of all the facts it replaces. Questions on merged or split facts are held until re-reviewed at Gate 2, unless the curator marks the change as minor.
- [ ] AC-C30: A fact's **effective importance** for a scope is its strongest anchor in that scope, or the strongest anchor of a preferred type when one is set (e.g. keywords only). The same rule sets question-generation defaults (AC-C13) and prep priorities.
- [ ] AC-C31: Every question records the **anchor(s)** it was written from. A question is live only while its own approved version, its facts and **the anchors it was written from** are live; work on another source never takes it offline. Prep only uses questions anchored in the textbook the child is enrolled with for that subject; coverage shows facts with no live question anchored in a given textbook.
- [ ] AC-C32: **Standards:** curricula and industry standards (CAPS first; others such as Cambridge or IEB later) are loaded from their published documents (typically PDFs, e.g. one per phase, subject and language for CAPS) through the same ingestion pipeline. Each standard has its own tree of levels (CAPS: about 4–5, e.g. subject > grade > term/theme > topic > subtopic) and a mapping depth set by the curator; a curator confirms the extracted tree. Textbook index nodes, and through them facts, are mapped to standard nodes. A revision that matters is loaded as a separate standard.
- [ ] AC-C33: **Brand content licensing:** staff choose which textbooks and standards each brand offers (overlap allowed); each brand's catalogue and textbook choice for enrolment show only its licensed sources.
- [ ] AC-C34: **Reviewer mode** is set per textbook or subject: **AI review** (default in year 1) or **curator review**. Under AI review, an independent AI check (a different prompt, ideally a different model from the one that produced the item) reviews every fact, anchor and question: confident → approved and live, doubtful → the curator's queue. The curator spot-checks a random sample of auto-approved items at a configurable rate (**20% for written questions**), and the error rate is reported per textbook. If spot checks for a textbook and item kind find an error rate **above 5% over at least 20 checks**, auto-approval for that kind on that textbook **pauses automatically** and new items go to the curator's queue until a curator resumes it; a curator can also pause it by hand. Problem reports from parents and children (AC-C21) are the main safety net.
- [ ] AC-C35: **Back-office roles:** a **content curator** does all content work (uploads, review queues, spot checks, question generation, standards, exhibits, reviewer mode); a **moderator** marks children's answers against rubrics (the "close" queue, grader agreement samples and the grader evaluation set) and sees answer text without names or identifiers; a **system administrator** can do anything, including brand content licensing, settings and usage-limit flags. There is no teacher role.
- [ ] AC-C36: **Content AI quality is measured:** an evaluation set with gold labels covers every AI step (page reading, fact extraction, paraphrases, fact matching, index trees and standard mapping, standard extraction, question generation, and the AI reviewer, including planted errors). Every prompt, model, provider or pipeline change must pass it before going live: **every metric meets its target and none drops beyond tolerance**; a change made to improve quality must also improve its target metric. Go-live decisions are judged on the **held-out** part (about a third), which is never used for tuning. Content AI is multi-provider: each AI task can be routed to a different provider and model, and routes are compared on the same evaluation set (and optionally by shadow sampling of real tasks) on quality and cost. The first gold set exists before the first real textbook is ingested, and the curator can add any production correction to its **tuning** part with one click (never to the held-out part, which grows only from new, untuned pages).
- [ ] AC-C37: **Regenerate with feedback (herskep met terugvoer):** for a fact candidate, fact or question (one or a batch), the curator chooses what to redo (statement or paraphrase; question, model answer or rubric) and writes feedback. Slaag makes a new draft version of the same item, which goes back through review. The feedback is kept with the version.

#### Question generation
- [ ] AC-C12: Question generation is **started by the curator** for a **selection of approved facts**, independent of how they were uploaded: facts ready for questions (no questions yet), facts approved since a date or the last run, by structure (one or more textbooks, index node(s) or page ranges), or hand-picked. A run can span several textbooks; facts still in review are skipped. It never runs automatically.
- [ ] AC-C13: The generation dialog is **pre-filled with defaults**, scaled by importance: around 4 questions per Core fact, 2 per Supporting fact, and 0–1 per Peripheral fact, with types chosen by fact type (definition → define the term / match term to definition / fill in the keyword; fact or date → multiple choice / true-false with correction / fill in the blank; process or list → put steps in order / name the missing step; cause and effect → short written "why"; diagram → label the image; some multi-fact paragraph questions). The curator can **override** the number per fact and which types are included. ***Staging:** the diagram-labelling question type is deferred (D3). See [Architecture → Debt Ledger](logical-design/ARCHITECTURE.md#debt-ledger).*
- [ ] AC-C14: The curator chooses whether questions and model answers are based on the **paraphrased** statements (default) or the **verbatim** text of the anchor the question is written from, i.e. that textbook's exact wording (e.g. where exact textbook wording of a definition is examined). Verbatim is allowed **only for open sources**, and learners may then see that exact wording in questions and model answers.
- [ ] AC-C15: Each question gets an easy, medium or hard rating and stays linked to its source fact(s).
- [ ] AC-C15a: Generation **explicitly produces a model answer for every question**, written from the source fact(s) (verbatim or paraphrase, per AC-C14) and citing the fact(s) it comes from. The model answer contains nothing that isn't in the source facts.
- [ ] AC-C15b: Generation also produces a **marking rubric** for every question, so marking is systematic and repeatable. For written types, partial credit is expressed by **weighted key points**, which points are **required**, and thresholds for correct and partial. The rubric defines three outcomes:
  - **Correct:** the required key points (e.g. the keyword and its defining idea) are all present; acceptable alternative wordings and synonyms are listed.
  - **Partial:** which subset of key points earns partial credit (e.g. the right term but an incomplete definition, 2 of 3 steps in the right order, most labels correct).
  - **Incorrect:** missing or wrong key points, plus known misconceptions and wrong answers that must never be marked correct.
  For mechanical types the rubric is derived automatically (the correct option, sequence or blank; partial credit rules for ordering, matching and labelling). For written types it lists key points with their weight.
- [ ] AC-C15c: Reviewers see and can edit the model answer and rubric together with the question at Gate 2. A question can't go live without an approved model answer and rubric, and rubric edits are versioned with the question (AC-C20).
- [ ] AC-C16: The curator can return to any selection later and **"generate more questions"**. New questions are added to the existing ones, avoid duplicating questions already generated (including rejected ones), and go through Gate 2. The curator can also **regenerate** questions for selected facts: new questions go through Gate 2, and old questions are retired once at least one replacement is approved and the run's other new questions for that fact have been reviewed. **Retirement is scoped to the run's anchors:** only old questions written from the anchors in the run's selection (that textbook) are retired, and only once a replacement from the same textbook is approved; questions on the same fact written from other textbooks' anchors are untouched. Content curators may retire questions; only content curators retire facts.
- [ ] AC-C17: Every generation run is logged (who, when, selection, mode, options used, number of questions created, and numbers dropped as duplicates or as invalid).

#### Question review & quality
- [ ] AC-C18: **Gate 2, risk-based:** questions of mechanical types (multiple choice, true/false, fill in the blank, step ordering) go live after a curator reviews a random **10% sample of each generation run's batch for each textbook** (rounded up, **at least 5**; a batch of 5 or fewer is reviewed in full) and **≥ 95%** pass. A passing sample approves the whole question (question, model answer and rubric) for every unsampled question in the batch. If the sample fails, the whole batch is reviewed. Judgement types (written definitions, "why" answers, paragraph questions, diagram labelling) are **always fully reviewed**. *This describes curator review; under AI review (the year-1 default, AC-C34) every question, including judgement types, is checked by the AI and sampled by the curator.*
- [ ] AC-C19: Reviewers (curators when switched on, otherwise the curator for items the AI check doubts) work through queues for facts and questions: approve, edit or reject, and set difficulty and topic weight.
- [ ] AC-C20: Every content change is versioned; only approved versions are live, and a draft never takes the approved version offline. A fact's core (statement, paraphrases) and each of its source anchors are versioned and reviewed separately, so one source can go live while another is still in review; a fact's links are versioned separately too. Each item has at most one draft at a time, and reviewers may approve their own edits made while reviewing. When a fact-core edit is approved, the reviewer marks it **minor** (its questions stay live and are queued for Gate 2) or **material** (its questions are taken offline until Gate 2).
- [ ] AC-C21: Parents and children can "report a problem" on any question. The report sends the item back to review, and an item with 3 or more open reports is hidden automatically until reviewed.
- [ ] AC-C22: Content is traceable end to end: question → anchor(s) → fact(s) → page → upload → textbook.
- [ ] AC-C23: Launch content is **released term by term**: each term's content for the launch textbooks is live **at least 2 weeks before that term starts** (Term 1 by the full launch, Term 2 by 23 March 2027, Terms 3 and 4 two weeks before their start dates).
- [ ] AC-C38: **Usable coverage.** An index node is **covered** when every **Core** fact in it has **at least 2 live questions** and every **Supporting** fact at least 1 (Peripheral facts are optional). A textbook is **supported** when every node of the current term is covered; only supported textbooks can be chosen for a child (AC-L1a).
- [ ] AC-C39: **What families see when content isn't ready.** A textbook that isn't supported yet isn't offered; the parent sees that it's coming soon and can join the notify list. In the scope picker, pages and topics not covered yet are shown as not available yet. If a test's whole scope isn't covered, the planner says so instead of creating an empty prep plan; if part of it is covered, prep covers that part and the parent is told what is missing.
- [ ] AC-C24: Textbook page photos, and verbatim text from **closed** sources, are visible only to Slaag staff and reviewers (open-source wording may appear in questions and model answers, AC-C14); learners see questions, model answers, **open** exhibits (from open sources or approved open alternatives) and references to their own textbook (page numbers and index sections) only.

### Test/Exam Planner
- [ ] AC-P1: The parent or the child can add a test or exam with a type, subject, date and scope.
- [ ] AC-P2: Scope can be set by selecting from the textbook's content tree (offered first) **or** by entering page ranges. Entered pages are shown with the topics they cover (e.g. "Bladsye 56–61: Eenheid 2 · Rotasie: dag en nag"), so a family whose book numbers pages differently can switch to choosing topics.
- [ ] AC-P13: A test keeps its scope **as chosen** (topics or pages) and is re-resolved to facts **at the start of each session**: newly approved facts join, retired facts drop out, merged or split facts carry mastery over, and changes never take effect during a session. Readiness is recalculated after each change.
- [ ] AC-P3: When a child adds or edits a test or exam, the parent is alerted and can view and edit every detail, including the prep session date and time.
- [ ] AC-P4: Slaag suggests **one** next prep session date and time; the child or parent accepts it or changes it.
- [ ] AC-P5: A child can start a system session manually at any time and create ad-hoc sessions on a subset of the scope.
- [ ] AC-P6: After a session, Slaag suggests the next step based on the time remaining and the results.
- [ ] AC-P7: After the test date, the child is asked to rate it **tough / ok / good** and can optionally enter a % or mark.
- [ ] AC-P8: Ratings and marks are stored as a per-child performance record and feed per-child engine tuning.
- [ ] AC-P9: The suggested time is the same time of day as the child's last completed session, otherwise a default the parent can set (e.g. 16:00), on the next suitable day. **No session is ever scheduled on the test day itself**; the child can still start one that day (AC-P5, P11). A test added today gets its first suggested session on the next suitable day before the test, while the child can always start one now.
- [ ] AC-P10: The sessions still needed are estimated from the facts not yet mastered and spread evenly over the days left, with at least 1 day between sessions when time allows.
- [ ] AC-P11: If the test is today or tomorrow, Slaag offers a short last-minute session on weak **Core** facts (margin keywords first), with a calm, no-panic message.
- [ ] AC-P12: Editing scope mid-plan adds new topics to the next session and drops removed topics from the plan. After the test date, suggestions stop and the rating prompt appears.

### Prep Session Engine
- [ ] AC-E1: Under the Standard strategy, the first session for an assessment is an adaptive **diagnostic** that takes **≤ 15 minutes** for one test scope. Under Incremental, a diagnostic runs per portion, within the same time limit.
- [ ] AC-E2: A regular prep session lasts **10–20 minutes**.
- [ ] AC-E3: Knowledge tracing keeps a mastery estimate **per fact**, scoped to the assessment, rolled up to subtopic and topic for reporting.
- [ ] AC-E4: Mastery-based progression: a fact counts as mastered only when its estimate passes a configurable threshold.
- [ ] AC-E5: Adaptive learning changes content, questions and difficulty based on demonstrated proficiency.
- [ ] AC-E6: The engine uses retrieval practice, spaced repetition at increasing intervals, error-based remediation, and interleaving.
- [ ] AC-E7: **Core coverage first.** If the plan is feasible and its sessions are completed, it covers every in-scope **Core** fact **at least once** and every weak Core fact **at least twice** before the test date. **Supporting** facts are included as the runway allows, highest weight first; Peripheral facts only when time remains after that.
- [ ] AC-E7a: **When there isn't enough time.** On planning and every re-plan (a missed session, a scope change), if the remaining sessions can't cover the Core facts, the parent is told at once that there isn't enough time to cover everything and that prep focuses on Core facts first, and the plan moves to a tighter strategy. Elaborating facts whose keyword isn't mastered in time stay unpractised (AC-E22); this is accepted.
- [ ] AC-E7b: **Facts without live questions** are an internal problem: they are left out of the plan and of readiness, are **never shown to parents or children**, and are flagged to curators as a coverage gap.
- [ ] AC-E8: Written answers are assessed **directly by a language model** against the question's model answer and rubric, which judges **each key point** of the rubric as met, missed or uncertain, flags known misconceptions and reports a confidence level. The rubric's rules (required points, weights and thresholds) then decide **correct**, **partial** or **incorrect**. There is no keyword or similarity pre-check. When a required point is uncertain or confidence is below a configurable threshold, a second, more capable language model re-assesses **only the uncertain key points** with the same rubric; when confidence is low but no key point is uncertain, it re-assesses **every** key point. **Budget checks, in order:** before the primary call, the daily per-child limit (AC-E25; if reached, the session stops); before an escalation, the per-session escalation cap (if used up, there is no escalation, uncertain points count as not met, and the result is no worse than **"close"**). **While marking,** the child sees the model answer at once with a small "busy marking" indicator and the session never waits; if grading fails or takes longer than **20 seconds**, the answer shows as "close", is retried in the background, and mastery is updated when the result arrives. The grade records which key points were met or missed, so the child can be told what was missing. The model answer is always shown straight away. Partial answers earn partial mastery credit (configurable).
- [ ] AC-E9: The grader's correct / partial / incorrect mark agrees with a **moderator** marking with the same rubric **≥ 90%** of the time on a reviewed sample (measured during early access, AC-L1). The sample includes **every "partial" and "close" answer** plus a random share of the rest. Agreement is reported **by verdict, question type and grade**: ≥ 90% overall and ≥ 80% for each verdict and grade with at least 30 answers. "Close" is not a verdict and is left out of agreement; its share is tracked (target ≤ 10% of written answers). Disagreements are reviewed weekly by the owner or a second moderator, and recurring patterns become rubric fixes and grader evaluation cases.
- [ ] AC-E10: Results of ad-hoc sessions are included in the next system-generated session.
- [ ] AC-E11: Grading respects a configurable cost cap per session. Once the cap is reached, low-confidence answers are not escalated and are marked "close".
- [ ] AC-E12: Children's Afrikaans spelling slips don't by themselves make an answer wrong. Answers the grader can't decide are marked **"close"**, never wrong, and are queued for a **moderator** to mark with the rubric during early access. After early access, moderators mark only a **sample** of "close" answers for quality checks; an unmarked "close" answer counts as **partial** for mastery (never wrong, never full credit). Fill-in-the-blank answers are checked by spelling-tolerant matching; one that is neither a near match nor clearly wrong is marked "close".

#### Prep strategies
- [ ] AC-E13: The runway ratio (prep days remaining ÷ count of Core and Supporting facts in the scope, weighted by importance and difficulty) is calculated when an assessment is added and recalculated whenever its date or scope changes or a day passes. It is never shown to users as a number.
- [ ] AC-E14: The engine picks a strategy using configurable cut-offs: **Incremental** above the upper cut-off, **Standard** between them, **Last-minute** below the lower cut-off (today or tomorrow always counts as Last-minute, per AC-P11).
- [ ] AC-E15: Incremental splits the scope into ordered **portions** along CAPS topic and textbook page boundaries. Each portion has a study instruction ("study pages 56–61 by Wednesday") followed by prep sessions on that portion only. Remaining portions are spread across the runway, and the last part of the runway is kept for a cumulative, interleaved review of all portions.
- [ ] AC-E16: When the child completes a portion, the parent receives a progress update (push + email, per AC-O rules) showing the portion's mastery and what comes next.
- [ ] AC-E17: The next-session suggestion stays one session at a time (AC-P4); the active strategy decides that session's portion and focus.
- [ ] AC-E18: The parent and the child can each switch the strategy (e.g. Incremental → Standard). If the child switches, the parent is alerted; if both change it, the parent's choice wins. **Precedence:** a test today or tomorrow is always Last-minute and can't be switched; otherwise a manual choice sticks, and automatic compression (AC-E19) only happens when nobody has chosen manually.
- [ ] AC-E19: If the runway shrinks (missed sessions, a moved date, a bigger scope), the engine re-plans and can move to a more compressed strategy, explaining this in a calm message to the child and parent. If the strategy was chosen manually and the runway can no longer support it, the parent is instead alerted with a suggested switch, and nothing changes until they accept it.
- [ ] AC-E20: For every assessment, the strategy used, any switches, the per-portion results and the outcome (rating and mark) are recorded. Per-child tuning adjusts that child's cut-offs and portion sizes, and new strategies can be added as plug-ins without changing the planner, the grader or the session runner. ***Staging:** recording strategies, switches and outcomes is in v1; per-child tuning is deferred (D1). See [Architecture → Debt Ledger](logical-design/ARCHITECTURE.md#debt-ledger).*

#### Importance-weighted prep
- [ ] AC-E21: Question selection, spacing and repetition are **proportional to importance**: Core facts (above all margin keywords and definitions) are asked first, more often, and reviewed at shorter spaced intervals; Supporting facts less often; Peripheral facts only when time allows, and never in Last-minute sessions.
- [ ] AC-E22: A fact linked as **elaborating** a keyword is only drilled after the keyword itself is mastered, when the keyword fact is in the assessment's fact set. A restatement of the same knowledge is an extra anchor on one fact (AC-C29), so it is never drilled separately.
- [ ] AC-E23: An assessment counts as "ready" when the weighted mastery of its Core facts reaches a configurable threshold. Readiness % shown to parents is weighted by importance, so Peripheral facts barely affect it. **Unpractised Core facts count as not mastered**, and the parent sees how many there are next to the percentage (e.g. "Gereed 62% · 8 kernfeite nog nie geoefen nie").
- [ ] AC-E24: Importance tiers and weights are inputs that later per-child and outcome-based tuning (AC-E20) can learn from, e.g. which facts appeared to matter in tests children rated "tough". ***Staging:** deferred with per-child tuning (D1). See [Architecture → Debt Ledger](logical-design/ARCHITECTURE.md#debt-ledger).*
- [ ] AC-E25: **Daily inference limit per child:** at most a configurable number of a child's written answers per day (default **300**) are sent to a language model, counted per child across all devices and the parent's app. Past the limit, the child's **sessions stop for the rest of the day**: the current session ends with its progress saved, no new session can start until the next day, and the child sees a neutral "done for today" message. The first time a child reaches the limit in a day, the child's account is flagged (visible to **staff only**, whichever device was used) and a system administrator is notified. Staff can clear the flag or set a different limit for that child, which lets sessions start again the same day. A suggested session that can't start because of the limit counts as missed as normal. The limit mechanism is generic so other limits can be added later.

### Parent Oversight & Alerts
- [ ] AC-O1: Push + email **within 5 minutes** when a child adds or edits a test or exam.
- [ ] AC-O2: At the scheduled session time, a push goes to the child and the parent.
- [ ] AC-O3: If no session is started within **2 hours** of the scheduled time, it is logged as **missed** and the parent is alerted. A **full system session** completed on the scheduled day (started manually or early) satisfies the slot and cancels its reminder and missed alert; an ad-hoc session on part of the scope doesn't.
- [ ] AC-O4: Push + email **within 5 minutes** when a session is completed, with the score, weak topics and the suggested next step.
- [ ] AC-O5: A weekly digest email is sent every Sunday evening.
- [ ] AC-O6: The per-child dashboard shows upcoming tests and exams, readiness % per test (importance-weighted, AC-E23), weak topics and weak keywords, credits and reward goal, and a full log of planned, missed, completed and ad-hoc sessions.
- [ ] AC-O7: The parent can mute any alert type for each channel (email/push), including portion-progress and strategy-switch alerts.
- [ ] AC-O8: Wherever a criterion says **push**, a user without the Android app (web-only, including iPhone) gets **email** instead.

### Child Experience & Gamification
- [ ] AC-G1: All child-facing text is in Afrikaans, at a reading level suitable for Grade 4.
- [ ] AC-G2: Wrong answers never produce negative or shaming language; the child sees an encouraging line plus the model answer. For a partial answer, the child sees what they got right and which key point was missing.
- [ ] AC-G3: Every completed session ends with a celebration animation, praise, and the credits earned. Celebrations can always be skipped, and a **reduce-motion** setting (also following the device's own setting) replaces them with a static screen.
- [ ] AC-G4: Credits are earned only in the app (no money value, no shop), for **the work**: completing a session, keeping a streak, and entering a post-test rating and mark (once per test; the mark's value doesn't change the credits), according to a parent-visible credit table. Adding a test and finishing early earn nothing. Self-reported marks are labelled **unverified**, the parent can see and correct them, and tuning uses them only in aggregate with outliers left out.
- [ ] AC-G5: Credits unlock levels, badges and cosmetic items.
- [ ] AC-G6: A parent can optionally set a real-life reward at a credit target. Slaag tracks progress towards it; the parent provides the reward.
- [ ] AC-G7: **Runs smoothly,** measured on a reference phone (2 GB RAM, Android 10, entry-level Samsung Galaxy A0x class) over throttled 3G: app start **≤ 4 seconds**, moving to the next question **≤ 300 ms**, and no crash in a 15-minute session.
- [ ] AC-G7a: Every parent and child journey works in the web app on current mobile browsers (Chrome on Android, Safari on iPhone) and desktop browsers (Chrome, Edge, Safari, Firefox), with layouts that suit phone and desktop screens.
- [ ] AC-G8: A 15-minute session uses < 5 MB of mobile data, including question prefetch, open exhibits, answer syncing and retries; installing or updating the app and the web app's first (then cached) load are excluded.
- [ ] AC-G8a: **Interruptions:** on Android, answers are saved on the phone, sync when it is back online, and the session can be resumed; on the web, unsent answers are kept in memory only, so a reload resumes from the last synced answer; grading that is cut off falls back to "close" (AC-E8).
- [ ] AC-G8b: **Accessibility** (aiming at WCAG 2.2 AA on the web): full keyboard use, screen-reader labels on every control, text enlargeable to 200% without broken layouts, and AA colour contrast.
- [ ] AC-G9: Streaks are visible to the child and shown on the parent dashboard.

### Language
- [ ] AC-X1: Every user-facing string (web, apps, emails, push, digest, help pages, praise and humour, grader feedback) comes from per-language resources; an automated check finds no hard-coded user-facing text.
- [ ] AC-X2: Supported languages are `af` and `en`; only `af` is enabled in year 1, and enabling `en` is a configuration change, not a code change.
- [ ] AC-X3: The language is resolved as explicit choice > entry point (landing-page path or landing-link tag) > default `af`, and the result stays the same from the landing page through sign-up and the first app session.
- [ ] AC-X4: At registration the resolved language is saved on the account's **brand membership** (each brand has its own allowed languages); all children use it within that brand, and it drives the UI, emails and push. **Slaag supports only Afrikaans**, so there is no language choice in Slaag; changing language within a brand that allows several is deferred until such a brand exists.
- [ ] AC-X5: Every textbook, index node, fact, paraphrase, question and model answer has a language tag; a child only ever sees content in the brand membership's language, **except for a language subject**, whose content is in that language (e.g. English as a subject is in English, while Slaag's screens stay Afrikaans). Children are assumed to take every other subject in Afrikaans.
- [ ] AC-X6: Landing pages, app store listings and notification templates exist for each enabled language.
- [ ] AC-X7: Before the PayFast payment window and the Google sign-in screen, Slaag shows a short explanation of the step in the **resolved language** (Afrikaans in Slaag).
- [ ] AC-X8: Grader feedback and the model answers shown are in the account's language.

### Multi-brand
- [ ] AC-B1: Brand name, logo, colours, mascot, tone and copy, domains, email sender, legal pages, store IDs, OAuth clients, push settings, PayFast merchant and allowed/default languages all come from a brand configuration record; an automated check finds no hard-coded "Slaag" in user-facing code or templates.
- [ ] AC-B2: Requests are resolved to a brand by domain (web) or app ID (apps); an unknown domain is rejected.
- [ ] AC-B3: Language is resolved **within** the brand (AC-X3) and limited to that brand's allowed languages.
- [ ] AC-B4: Each brand ships its own Android app from the same codebase, using per-brand build config.
- [ ] AC-B5: A parent who signs in with the same Google account or email and password on a second brand is recognised as the same person. They can use that brand after subscribing to it; each brand's subscription is billed by that brand's PayFast merchant.
- [ ] AC-B5a: **Shared across brands:** the account and its users, and children's basic profiles (name, grade, school, province). **Per brand:** textbook enrolments, tests and their plans, mastery (facts are language-specific), credits, rewards and reward goals, and linked devices (each brand has its own app).
- [ ] AC-B6: Every message, email, page and screen shown to a user carries only the branding of the brand they're currently using.
- [ ] AC-B7: The engine and content back office are shared; a content set can be enabled for any brand that allows its language.
- [ ] AC-B8: A test (non-production) second brand with its own domain can be set up purely through configuration and per-brand app builds, proving AC-B1–B7 before launch. ***Staging:** the test second-brand rehearsal moves to after launch (D5); brand configuration and the hard-coded-brand check stay in v1. See [Architecture → Debt Ledger](logical-design/ARCHITECTURE.md#debt-ledger).*

### Launch & Year-1 Success
- [ ] AC-L1: **Early access** opens in **January 2027**: public and paid, with the first marketing campaign (target 5 January). AC-E1, E2, E7 and E9 are measured on its first real use; there is no closed pilot.
- [ ] AC-L1a: During early access, **checkout opens only for a child whose subject textbooks are all supported** (AC-C38). Otherwise the parent sees that their textbook is coming soon and can leave an email to be told when it's ready (a notify list, not a waitlist for access).
- [ ] AC-L1b: **Release gate** for public checkout and the campaign start, all true on production: PayFast contract tests and Safety Net Map #4 green; a staff member completes a real paid sign-up, cancellation and refund; every Core fact in Term 1 scope of the early-access textbooks has live questions; grading works end to end, including escalation and the "close" queue; privacy notice, consent and Meta events verified; device linking works on Android and web.
- [ ] AC-L1c: **If the start slips,** the Term 1 target date stays 19 March 2027 (end of term), the campaign's warning lines move with the actual start, and the owner reviews the 250 target if the slip is more than 2 weeks.
- [ ] AC-L2: **Full launch** in **February 2027**, with all Term 1 launch textbooks.
> These are **year-1 goals, not release gates**; the only release gate is AC-L1b.

- [ ] AC-L3: Parent **NPS ≥ 40**. The survey goes to parents **30 days after sign-up** and **at the end of each term**, and is judged per term once there are at least **30 responses**.
- [ ] AC-L4 *(decided 2026-12-10)*: **≥ 60%** of tests get at least one completed full system session (counting tests whose date has passed and that were added at least 2 days before it; ad-hoc sessions don't count); **≥ 70%** of sign-ups renew in month 2 (their **second recurring collection** after activation succeeds; cooling-off refunds excluded from both sides); **250 sign-ups by 19 March 2027**, the end of Term 1, from the first marketing campaign (business target set 2026-11-24; see [CAMPAIGN-PLAN.md](marketing/CAMPAIGN-PLAN.md)).

## Assumptions Exposed & Resolved
| Assumption | Challenge | Resolution |
|------------|-----------|------------|
| Content must exist before anything works | Where does textbook-specific content come from? (R1) | AI drafts from textbook copies Slaag owns; teachers approve every item |
| The launch engine can be a subset | Proposed an MVP of 3 techniques (R2) | User chose **all techniques** in the first release |
| Native apps are a later phase | How do alerts reach people without native apps? (R3) | An Android app with push in year 1 (originally store apps for both platforms, later narrowed to Android); no WhatsApp |
| Content must be textbook-specific | Contrarian: could it be CAPS-topic-based? (R4) | Originally a hybrid (CAPS bank + per-textbook overrides); revised 2026-11-16: the textbook is the primary index, with facts cross-referenced to CAPS |
| "Credits" | Simplifier: what's the minimum? (R6) | In-app only + reward goals set by parents |
| Lasting mastery across the year | Ontologist (R8) | No: each test or exam stands alone |
| Per-child pricing | (R11) | Flat fee per account, ≤ 3 children, PayFast (R149/month, set 2026-11-24) |
| "Negotiate" a schedule | Study windows proposed (R12) | One suggestion at a time; rules in R16 |
| The apps can sell subscriptions | Store billing rules (R14) | Web-only checkout; no purchase UI in the apps |
| "JEV" grader | What is it, and what does it cost? (R15) | Two-step grader: similarity first, then a small LLM; cost cap. *Revised 2026-11-16:* language-model evaluation for every answer, escalating to a more capable model below a confidence threshold; cost cap |
| Children sign in with credentials | Revision (2026-11-16): the user wanted children's access to be effortless | Parent-authorised device linking by code or QR; a name picker on shared devices; no child credentials |
| Brand and product are Afrikaans-only forever | Revision (2026-11-16): future English audience | Language-driven from day 1; Afrikaans enabled, English switched off; language from explicit choice > entry point > default |
| One brand forever | Revision (2026-11-16): English may be a different brand on a different domain | Multi-brand platform; brand is a config record resolved by domain or app; shared parent identity, per-brand subscriptions |
| Province matters | What does it change? (R20) | User expanded scope: pick a school from ~2,000 preloaded schools; province purpose assumed reporting-only |

### Open assumptions & risks
- ⚠️ **Delivery risk (highest):** about 11 weeks from 2026-11-14 to the February 2027 production launch, with the full engine, the Android app and responsive web app, PayFast billing, the back office, and curator-approved content across Gr 4–7 × 3–4 subjects × 2–3 textbooks × 4 terms. Planning should stage content (e.g. Term 1 topics first, since a February launch only needs Term 1 tests) and sequence the engine techniques behind a working core.
- **Province:** assumed reporting-only, with the national school calendar (the user expanded scope to school selection without stating province's purpose). The school list could fill in province automatically.
- **Custom school names:** assumed saved as entered and flagged for staff to add to the master list. Not confirmed.
- ~~**School list source:** where the ~2,000 schools come from is to be confirmed.~~ Resolved 2026-12-10: a one-time import from the owner's spreadsheet, which includes each school's province.
- ~~**KPIs other than NPS:** proposed in R17 but not explicitly confirmed (AC-L4).~~ Confirmed 2026-12-10.
- **Textbook copyright:** AI extraction from photographed copies Slaag owns needs legal review. Paraphrased statements (AC-C8, C14) are a partial buffer, not a legal clearance. **Deferred by the owner (2026-12-10, PRD review point 3):** no rights record, rights gates or source withdrawal before launch; revisit when a publisher makes contact or before a legal review.
- **Importance defaults:** the tier signals (AC-C26), default weights, question counts per tier and the readiness threshold are set and tuned during early access.
- **Content ingestion assumptions:** only Slaag content staff upload; a textbook is identified by edition/ISBN as well as title; the quality bar for fact extraction (e.g. share of facts approved without edits) is set during early access.
- **Fee amount:** R149 per month per account (decided 2026-11-24); config value.
- **Delivery risk, wider scope:** device linking, the language system, brand configuration (including a test second brand) and the strategy layer add to the 11-week build window above.
- **Children across brands:** assumed shared with the parent identity, and can be enrolled under either brand.
- **Language per brand:** the account's language is stored per brand membership, so one account can use Afrikaans on Slaag and English on another brand.
- **POPIA for shared identity:** privacy notices must say that the operating company (Slaag Group) shares one sign-in across its brands; consent is recorded per brand.
- **Strategy switching:** if the child switches strategy, the parent is alerted; if both change it, the parent's choice wins.
- **Strategy cut-offs:** initial runway-ratio cut-offs and portion sizes are set during January 2027 early access.
- **PayFast capabilities:** the billing flow assumes PayFast notifies Slaag of failed attempts (possibly every attempt) and reports the subscription's status (active/paused) in the notification or through its API, and sends webhooks for card nearing expiry and successful payment, and supports reactivating a paused subscription through a new checkout. Check this against PayFast's subscription API early in planning.
- **Apple sign-in rule (future):** if an iOS app is added later, Apple's guideline 4.8 may require Sign in with Apple alongside Google; this must be checked then. It doesn't apply in year 1 (no iOS app).
- **Reactivation charge:** assumed to work like a first checkout, with a pro-rata charge to the next 2nd of the month.
- **Partner membership check** *(after launch)*: assumes self-declared membership with a membership number, checked afterwards by the partner from an export. Live verification through a partner's system is future work and depends on each partner.
- **Existing subscribers** *(after launch)*: offers are assumed to apply to new and returning subscribers only. Whether an account that already pays can switch to a partner discount is to be confirmed.
- **PayFast amount change** *(after launch, with offers)*: automatic reversion assumes Slaag can change the recurring amount of an existing PayFast subscription through its API. Check this early in planning.
- **Partner agreements:** permission to use partner names and logos, any commission or revenue share, and the partner's role in promoting offers are business agreements outside the product. Price-change notices should be checked against consumer-protection rules.
- **Ad-platform matching without a browser tag:** server-side events matched on the captured ad click ID, hashed email, account ID, IP address and user agent (AC-M6) are assumed to give Meta enough signal to optimise for sign-ups. Check the event match quality in the first weeks of the campaign.
- ⚠️ **Ad-platform sharing without consent (accepted risk):** hashed emails and subscription events linked to them are personal information under POPIA. Slaag relies on a privacy-notice line only, with no consent or opt-out (product owner decision 2026-11-24). Revisit if a parent or the Information Regulator raises it, before adding a second ad platform, or when legal review is done.

## Technical Context
Greenfield: the repo currently contains only tooling and planning docs.
- **Clients:** a web app responsive for mobile and desktop browsers, and an Android app with native push; no iOS app in year 1. Frameworks and app architecture are specified in the separate architecture document.
- **Auth:** parents use Google OAuth or email and password (verified email, reset by emailed link, rate-limited, hashed passwords). Children use parent-authorised device linking (a one-time code/QR, 15-minute expiry, single use) that creates a long-lived device credential the parent can revoke; there is no child login.
- **Payments:** PayFast (onsite checkout, recurring billing, card update, pause and reactivate); web-only; subscription status driven by authenticated, idempotent PayFast webhooks.
- **Notifications:** email (parents), push (parents and children).
- **Marketing:** ad platform (Meta) through its Marketing API (spend import), Conversions API (server-side events) and Custom Audiences (hashed Parent-user emails); no browser tag; disclosed in the privacy notice.
- **AI:** OCR of photographed pages (Afrikaans/English); AI fact extraction, paraphrasing, index/CAPS tagging and curator-initiated question generation, all behind curator review gates; runtime language-model-based grader against rubrics (confidence threshold with escalation to a more capable model, cost-capped). Model and vendor choices are in the separate architecture document.
- **Learner modelling:** knowledge tracing per assessment + spaced-repetition scheduling, under a pluggable **strategy layer** (runway ratio → Incremental / Standard / Last-minute), with per-child tuning of cut-offs and portion sizes from recorded outcomes.
- **Back office:** web-only content back office with versioning and a review queue.
- **Hosting/compliance:** South African or international cloud region; POPIA, including cross-border transfer conditions (section 72) when data is held outside South Africa.
- **Multi-brand:** brand configuration records; brand resolved by domain or app ID; per-brand Android app builds, OAuth clients, push credentials, email domains and PayFast merchants; shared identity, engine and content.
- **Internationalisation:** per-language string resources for every surface; language resolved from explicit choice > entry point > default `af`; language-tagged content; per-language email/push templates, landing pages and store listings; `en` switched off by a flag.

## Ontology (Key Entities)
| Entity | Type | Fields | Relationships |
|--------|------|--------|---------------|
| Brand | core domain | name, domains, visual identity, tone, email sender, store/app IDs, OAuth clients, push config, PayFast merchant, legal pages, allowed + default languages | has BrandMemberships; enables content sets by language |
| BrandMembership | supporting | account, brand, account language, acquisition entry point, POPIA consent timestamp, joined-at | links an Account to a Brand; owns that brand's Subscription |
| Parent (role) | core domain | a User with the Parent role in an Account, either the **account owner** or another parent (AC-A1c); sign-in method (Google / email+password), email verified, password hash held on the User | manages the Account; owns Subscription per brand through the Account; adds 1–3 Child members; sets ParentRewardGoal |
| Child (role) | core domain | a User with the Child role (no credentials); short name; grade, school and subjects on its LearnerProfile; province | member of an Account; attends School; has Subjects with Textbooks; has Assessments; earns Credits |
| School | supporting | name, province, preloaded flag / custom-entered | attended by Child (~2,000 preloaded) |
| Account | core domain | holder (individual; organisation later), members with roles | has 1+ Parent members and ≤ 3 Child members; has BrandMemberships |
| User | supporting | name, email, sign-in method, email verified (identity shared across brands) | member of Accounts with a role (Parent or Child; a Child user has no credentials) |
| LearnerProfile | supporting | grade, school, subjects with textbooks | one per Child member |
| Partner | supporting | name, logo, logo-use permission, contact, membership-number format, brand | has Offers and LandingLinks (Marketing) |
| Offer | supporting | partner (optional), name, sign-up window, discount (% or rand), discount period (months), sign-up cap, terms, status | applied to Subscriptions at checkout (Billing) |
| MarketingCampaign | supporting | brand, school term, phases (dates, budget), key messages, channels | has LandingLinks; sign-ups attributed to it |
| LandingLink | supporting | campaign and/or partner, tagged URL, code, QR, optional offer | creates Touchpoints |
| Touchpoint | supporting | landing link or tags, ad click ID, page, time | linked to a BrandMembership at registration |
| AdSpend | supporting | ad platform, ad, day, spend, impressions, clicks, results | imported from the ad platform |
| SubscriptionDiscount | supporting | offer, membership number, starts, ends, status (active/removed/expired), reversion notice sent | belongs to Subscription; at most one |
| Subscription | core domain | product, fee terms (standard fee, or after launch a fixed offer price with its end date), current fee, status (active/overdue/suspended/cancelling/cancelled), **paid-through date**, billing day = 2, pro-rata first charge, cancellation reason, status history | **one per billing account and product, for life**, reused on reactivation; belongs to a brand's billing account; collected through a PaymentMandate |
| PaymentMandate | supporting | PayFast subscription token, initial and recurring amounts, first billing date, status | PayFast's recurring authorisation for a billing account; **replaced** on reactivation (a new checkout), never reused |
| PayFast | external system | token, subscription status (active, paused, cancelled), next run date and collections completed (read by Slaag after each billing date), card-update page, notifications (ITN) for payments and cancellations | processes Subscription payments (web only); notifies Slaag of payments and cancellations; Slaag checks subscription status for failures |
| Subject | supporting | name, grade, active flag | Child activates Subject with one Textbook |
| Series | supporting | name as parents know it (e.g. Platinum, Kollig, Via Afrika), logo, notes | has Textbooks |
| SourceDocument (Textbook) | core domain | type (textbook first), title, series, edition/ISBN, grade, subject, language, cover | belongs to a Series (textbooks); has IndexNodes, Uploads, Pages |
| IndexNode | core domain | level (term/topic/subtopic), title, page range | belongs to SourceDocument (primary index tree); maps to CAPSNode |
| CAPSNode | supporting | grade, subject, term, topic, subtopic | cross-referenced by IndexNodes and Facts |
| Upload | supporting | PDF, grade, textbook, section, page ranges, uploaded by | produces Pages |
| Page | supporting | page number, image, OCR text, quality flag, version | belongs to SourceDocument; has SourceAnchors |
| Fact | core domain | stable ID, canonical statement, type, key terms, review status, language, lineage (merged from / split from) | has 1+ SourceAnchors; has Paraphrases; FactLinks (elaborates / part of / related) to other Facts; created by approving a FactCandidate; source of Questions; unit of mastery |
| FactCandidate | supporting | proposed statement, paraphrases, anchor, importance, links, reconciliation proposal (new / re-anchor / additional anchor), resolution | produced by extraction from a Page; resolved at Gate 1 into a Fact, an anchor on an existing Fact, or rejected |
| SourceAnchor | core domain | stable ID, source document + metadata, page version, section, page area, verbatim text, position type (margin keyword, body, summary…), importance signal, importance tier (Core/Supporting/Peripheral), weight, index node, CAPS node | references one Fact; versioned and reviewed separately; on a Page; written from by Questions |
| Paraphrase | supporting | text, review status | 1–2 per Fact |
| GenerationRun | supporting | curator, fact selection (any textbooks), mode (generate more / regenerate), options (count, types, verbatim/paraphrase), urgency, created / dropped counts, time | creates Questions; has one ReviewBatch per textbook |
| Question | core domain | type, difficulty, review status, language, based on (verbatim/paraphrase) | generated from Fact(s) and written from SourceAnchor(s) by a GenerationRun; has ModelAnswer; has ContentVersions |
| ModelAnswer | supporting | text, source fact references, based on (verbatim/paraphrase) | belongs to Question; generated with it |
| Rubric | supporting | format version, key points (statement, weight, required, accepted phrasings, source facts), correct and partial thresholds, known misconceptions, never-correct answers; mechanical variants (correct options, true/false, blanks with spelling tolerance, matching pairs, ordering sequence with partial rule) | belongs to Question; key points judged by the grader, mark decided by its rules; versioned |
| ContentVersion | supporting | version, author, status (draft/approved/hidden) | versions Facts, Paraphrases, Questions, ModelAnswers, Rubrics |
| StaffRole | supporting | **content curator** (all content work: uploads, review queues, spot checks, generation, standards, exhibits), **moderator** (marks children's answers against rubrics) or **system administrator** (can do anything) | held by staff users of the back office |
| ProblemReport | supporting | reporter, reason, status | raised by Parent/Child on Question; ≥3 open → auto-hide |
| Assessment (Test/Exam) | core domain | type, subject, date, scope, rating, mark, runway ratio, active strategy, strategy history | belongs to Child; has PrepSessions; has AssessmentMastery; has ScopePortions |
| PrepStrategy | supporting | key (incremental/standard/last-minute), cut-offs, portion-size rules, per-child tuning | chosen for Assessment; pluggable |
| ScopePortion | supporting | order, topics, page range, study-by date, status, mastery | belongs to Assessment (Incremental); has PrepSessions |
| PrepSession | core domain | kind (diagnostic/system/ad-hoc/last-minute/portion/cumulative review), scheduled time, status, score, duration | belongs to Assessment (and optionally a ScopePortion); contains LearnerResponses |
| LearnerResponse | core domain | answer text/choice, verdict (correct/partial/incorrect, or close if undecided), key points met / missed / uncertain, misconceptions found, evaluator used, confidence, question and rubric version | belongs to PrepSession; updates AssessmentMastery |
| AssessmentMastery | core domain | per-fact mastery estimate, rolled up to subtopic/topic | belongs to Assessment (not carried over to other assessments; carried over through fact merges and splits, AC-C29) |
| Alert | supporting | type, channel, mute settings | sent to Parent/Child Devices |
| Device | supporting | push token, platform (Android/web browser), linked child profiles, linked-at, revoked flag | belongs to Parent and/or linked to Child via DeviceLink |
| DeviceLink | supporting | one-time code, QR payload, child, expires-at (15 min), used-at | created by Parent; consumed by Device to link a Child |
| WeeklyDigest | supporting | week, summary | emailed to Parent |
| Credit | supporting | activity, amount | earned by Child |
| Badge/Level | supporting | name, unlock rule, cosmetic | unlocked by Credits |
| Streak | supporting | length, last activity | belongs to Child |
| ParentRewardGoal | supporting | description, credit target | set by Parent for Child |

## Ontology Convergence
| Round | Entity Count | New | Changed | Stable | Stability Ratio |
|-------|-------------|-----|---------|--------|----------------|
| 1 | 14 | 14 | - | - | - |
| 2 | 14 | 0 | 0 | 14 | 100% |
| 3 | 15 | 1 (Device) | 0 | 14 | 93% |
| 4 | 17 | 2 (TextbookPageMap, TextbookOverride) | 1 (ContentNode→CAPSTopic) | 14 | 88% |
| 5 | 17 | 0 | 0 | 17 | 100% |
| 6 | 20 | 3 (Badge/Level, Streak, ParentRewardGoal) | 0 | 17 | 85% |
| 7 | 20 | 0 | 0 | 20 | 100% |
| 8 | 20 | 0 | 1 (MasteryEstimate→AssessmentMastery) | 19 | 100% |
| 9 | 20 | 0 | 0 | 20 | 100% |
| 10 | 21 | 1 (WeeklyDigest) | 0 | 20 | 95% |
| 11 | 22 | 1 (PayFast) | 0 | 21 | 95% |
| 12–14 | 22 | 0 | 0 | 22 | 100% |
| 15 | 23 | 1 (LearnerResponse) | 0 | 22 | 96% |
| 16–18 | 23 | 0 | 0 | 23 | 100% |
| 19 | 25 | 2 (ProblemReport, ContentVersion) | 0 | 23 | 92% |
| 20 | 26 | 1 (School) | 0 | 25 | 96% |

## Revision History
| Date | Change |
|---|---|
| 2026-11-14 | Approved after the deep interview (20 rounds, 12% ambiguity). |
| 2026-11-16 | Revised after approval, at the user's request: **child device linking** replaces child credentials and PINs (AC-A6, A8–A12); **language-driven experience**, Afrikaans only in year 1 and English ready (AC-X1–X8); **multi-brand platform** with one parent sign-in across brands (AC-B1–B8); **prep strategies chosen by lead time** (AC-E1, E13–E20, AC-O7). The interview transcript below shows the original Round 9 answer, which this revision replaces. |
| 2026-11-16 | **Subscription management and billing lifecycle:** web account and subscription page; guided cancellation with reasons; PayFast-webhook-driven Overdue → Suspended states, replacing the 7-day grace period; reactivation by new checkout; card-expiry email and in-app notice (AC-A14–A16, A21–A27). Slaag determines first vs final failure from its own status plus PayFast's reported subscription status, and emails only on the first failure and on suspension, never on each attempt. |
| 2026-11-16 | **Parent sign-in:** Google or email and password only; Microsoft and Apple sign-in removed (AC-A1, A1a, A1b, A8, X7, B5). |
| 2026-11-16 | **Platforms:** year 1 is the **Android app + responsive web app** only; iOS app deferred; iPhone users use the web app and get email alerts (AC-A13, B4, G7a). |
| 2026-11-16 | **Framework references removed:** technology and framework choices moved to a separate architecture document. |
| 2026-11-16 | **Content ingestion:** photo-PDF upload tagged with grade and textbook; OCR; facts as the base layer, verbatim plus 1–2 paraphrases; textbook index primary (built from the table of contents) with a CAPS cross-reference, replacing the CAPS-bank hybrid; Gate 1 reviews every fact; curator-initiated, overridable, repeatable question generation; risk-based Gate 2; replace-and-redo re-uploads (AC-C1–C24, E3, E4, E7, E13, P10, X5). |
| 2026-11-16 | **Fact importance:** Core/Supporting/Peripheral tiers and weights proposed by AI from textbook signals (margin keywords highest) and confirmed by teachers; typed fact links (elaborates/duplicates/part of/related); prep, question counts and readiness weighted by importance (AC-C7, C10, C13, C25–C28, E7, E13, E21–E24, P11, O6). |
| 2026-11-16 | **Model answers and marking rubrics:** question generation explicitly produces a model answer from the source fact(s) and a rubric defining correct / partial / incorrect for every question; both are reviewed and versioned at Gate 2; the grader marks correct / partial / incorrect against the rubric, with "close" kept for undecided answers (AC-C15–C15c, E8, E9, E12, G2). |
| 2026-11-16 | **Partner campaigns:** partners (e.g. AfriForum, Solidariteit, OUTA) run campaigns with a sign-up window, a percentage or rand discount and a discount period; co-branded landing pages, links and codes; self-declared membership numbers checked by the partner; discount locked in at sign-up and reverted automatically to the standard fee after a 30-day notice; no stacking; partner reporting (AC-A28–A37). |
| 2026-11-16 | **Staging and deferrals:** the PRD now refers to the architecture document (v1 Scope & Staging, Debt Ledger) for which capabilities are deferred; *Staging* notes added to AC-A16, C6, C9, C13, C28, E20, E24 and B8. |
| 2026-11-16 | **Pilot pricing:** the open assumption that the January 2027 pilot is free is removed. |
| 2026-11-16 | **Grader:** the keyword/similarity first step is removed; every written answer goes straight to language-model evaluation against the rubric, with a confidence threshold that escalates to a more capable model, and the cost cap unchanged (Constraints, AC-E8, E11, Technical Context, Ontology). |
| 2026-11-16 | **Hosting:** the South African hosting requirement (Round 18) is removed; international hosting is allowed, subject to POPIA's cross-border transfer conditions (Constraints, Technical Context). |
| 2026-11-22 | **Facts and source anchors:** a fact can appear in several sources, each a source anchor with its own verbatim text and importance; fact IDs survive re-uploads (lightweight re-anchoring review); merges and splits carry mastery over; effective importance is the strongest anchor in scope (or of a preferred type); questions record their anchors and prep uses only questions anchored in the child's textbook (AC-C5, C11, C22, C25, C29–C31; Ontology). |
| 2026-11-22 | **Fact candidates, publishing, links:** extraction produces fact candidates that become facts only at Gate 1; approved items go live one by one; the "duplicates" fact link is dropped in favour of anchors (AC-C7, C10, C27, E22; Ontology). |
| 2026-11-22 | **Anchor versioning and the question live rule:** anchors are versioned and reviewed separately from the fact core; a question stays live while its own facts and anchors are live; fact-core edits are marked minor or material (AC-C20, C31; Ontology). |
| 2026-11-22 | **Review & Versioning and links:** one draft per item; Gate 2 batches per generation run; reviewers may approve their own edits; fact links versioned separately and defined by meaning, not layout; the elaborates gate applies only when the keyword fact is in the fact set (AC-C18, C20, C27, E22). |
| 2026-11-22 | **Ingestion pipeline:** automatic from upload to Gate 1; the index tree no longer blocks uploads; spreads split, unreadable page numbers assigned by a curator; facts may span two pages (AC-C2–C4). |
| 2026-11-23 | **Placement after the index tree:** pages and anchors are placed automatically when the tree is confirmed or corrected; facts can go live before placement (AC-C2). |
| 2026-11-23 | **Question generation:** runs take a selection of approved facts across textbooks, independent of uploads; regenerate mode; verbatim means the anchor's wording; Gate 2 samples per run and textbook (AC-C12, C14, C16–C18; Ontology). |
| 2026-11-23 | **Live catalogue:** learners may see page numbers and index sections of their own textbook, never verbatim text or page images (AC-C24). |
| 2026-11-24 | **Account, Marketing, offers (marketing-strategy session):** vocabulary moves from family to **Account** with **Users** as members in roles (Parent, Child); **Marketing & Acquisition** added (AC-M1–M10): term-based marketing campaigns, landing links and codes, touchpoints, server-side Meta events (`InitiateCheckout`, `Subscribe`, custom cancelled/suspended/reactivated), daily hashed Parent-user audiences, no browser tag, privacy-notice disclosure of ad-platform sharing (no consent or opt-out); partner **campaigns** become **offers**, and partners and offers move after launch (AC-A28–A37); fee set at **R149/month**; Term 1 target **250 sign-ups** (AC-L4); partners no longer described as a key channel. |
| 2026-11-23 | **Content open points resolved:** merge/split holds questions until Gate 2 unless marked minor; when regenerated questions replace old ones; who may retire facts and questions (AC-C16, C29). |
| 2026-11-23 | **Grading per key point:** the grader judges each rubric key point and the rubric's rules decide the mark; partial credit by weights, required points and thresholds; undecided fill-in-the-blank answers are "close" (Engine constraint, AC-C15b, E8, E12; Ontology). |
| 2026-11-23 | **Daily inference limit per child and grading cost:** at most 300 written answers per child per day go to a model; past it, sessions stop for the day, the child is flagged (staff only) and an administrator is alerted (AC-E25); escalation re-judges only uncertain key points (AC-E8). |
| 2026-11-23 | **Standards, editions, exhibits, brand licensing:** standards generalise CAPS (AC-C32); textbooks span editions and sources are open or closed (AC-C1); crops are exhibits, shown to learners only when open (AC-C9, C24); brand content licences (AC-C33). |
| 2026-11-23 | **AI review and edition labels:** AI review is the year-1 default reviewer with curator spot checks, teacher review switchable per textbook or subject (AC-C10, C18, C19, C34); edition labels on uploads (AC-C3); verbatim only from open sources (AC-C14); exhibit types (AC-C9). |
| 2026-11-23 | **Roles:** the teacher role is dropped; content curators do all content work and system administrators can do anything (AC-C35; teacher wording replaced throughout). Teachers remain only as external labellers of the grader evaluation set (AC-E9). |
| 2026-11-23 | **Moderator role:** the external answer markers are now **moderators**, a staff role that marks children's answers against rubrics ("close" queue, grader agreement, evaluation set); no teacher role remains (AC-C35, E9, E12). |
| 2026-12-02 | **PayFast sandbox spike results:** failed collections and suspension detected by Slaag checking each subscription's status at PayFast after the billing date, not by failure notifications (Accounts & billing constraint, AC-A14, A15); card on file and card-expiry warnings dropped because PayFast shares neither (AC-A21, A24, A25 withdrawn, A27); R5 minimum charge with nothing charged at sign-up below it (Accounts & billing constraint); a second product is free until the next 2nd, once-off purchases always through their own checkout (AC-A41). Findings: [spikes/PAYFAST-SANDBOX-SPIKE.md](spikes/PAYFAST-SANDBOX-SPIKE.md). |
| 2026-11-26 | **Billing design (billing-context session):** one subscription per product for life, reused on reactivation; all subscriptions of an account under one brand collected in one charge (AC-A41, future); cancellation stops PayFast billing at once and the parent can resume while Cancelling (AC-A40); no arrears on reactivation; 7-day cooling-off refund (AC-A38); standard fee changes move every subscriber after 30 days' notice (AC-A39); fee-changing and refund emails (AC-A27). Design: [logical-design/BILLING-CONTEXT.md](logical-design/BILLING-CONTEXT.md). |
| 2026-11-24 | **Teacher as future scope:** "teacher" is reserved for the deferred schools/teachers segment, including teaching-assistance features for teachers; moderators work in Prep (Scope table). |
| 2026-11-24 | **Content AI evaluation:** evaluation set and gate for every AI step in the content pipeline (AC-C36). |
| 2026-11-24 | **Regenerate with feedback** kept as a curator tool (AC-C37). |
| 2026-12-03 | **Series instead of publisher:** textbooks belong to a series (Platinum, Kollig, Via Afrika…); the publisher is no longer recorded; back-office lists filter by series (AC-C1; Ontology). |
| 2026-12-09 | **Multi-provider content AI:** each AI task kind routed to a provider and model; routes compared on the evaluation set and by optional shadow sampling (AC-C36). |
| 2026-12-10 | **Early access instead of a closed pilot** (PRD review point 1): January 2027 is public and paid, limited to supported textbooks (AC-L1a), behind a release gate (AC-L1b); slip rule for the Term 1 target (AC-L1c); February is the full launch (AC-L2). AC-E1, E2, E7 and E9 are measured during early access. |
| 2026-12-10 | **Launch content released term by term** (PRD review point 2): each term live 2 weeks before it starts (AC-C23); usable coverage and "supported textbook" defined (AC-C38); what families see when content isn't ready (AC-C39). |
| 2026-12-10 | **Textbook copyright risk deferred** (PRD review point 3): accepted by the owner for now; withdrawing a source (O13) stays parked. |
| 2026-12-10 | **Third-party AI marking disclosed** (PRD review point 4): the terms and conditions say prep answers are sent to third-party AI models for marking (AC-A2); the rest of the children's-data lifecycle is deferred. |
| 2026-12-10 | **Meta payload made exact** (PRD review point 5): IP address and user agent of the parent's browser request included and disclosed; events without a browser request or ad touchpoint still sent without those fields; IP and user agent cleared after 30 days (AC-M6, M8). |
| 2026-12-10 | **Sign-up is activation** (PRD review point 6): including R0 starts; `Subscribe` valued at the monthly fee; cooling-off counted from activation; "activated, never paid" reported separately (AC-M4, M6, M10, A38). |
| 2026-12-10 | **Deleting an account vs cancelling** (PRD review point 7): cancelling keeps access to the end of the paid month; deleting cancels at once, revokes devices, **pseudonymises** the account and keeps it 5 years, is ring-fenced to the brand, and lets the same sign-in start a new account later; failure handling and the inactivity clock defined (AC-A17). |
| 2026-12-10 | **Shared devices** (PRD review point 8): browser re-authentication for parent screens; child profiles never reach parent actions; sibling access accepted (AC-A11); unlinking deletes cached questions and unsent answers (AC-A12); during suspension, answers given before it are still accepted and cached questions cleared (AC-A15). Inactive accounts are pseudonymised after 12 months like a deletion (AC-A16). |
| 2026-12-10 | **Grader gaps closed** (PRD review point 9): low confidence with no uncertain point re-judges every key point; budget checks ordered; 20-second fallback to "close" with background retry (AC-E8); unmarked "close" counts as partial after early access (AC-E12). |
| 2026-12-10 | **Core coverage first** (PRD review point 10): the plan guarantees Core facts (once, weak ones twice) when feasible; Supporting facts as the runway allows (AC-E7); the parent is told when there isn't enough time (AC-E7a); facts without live questions stay internal and are flagged to curators (AC-E7b); unpractised Core facts count against readiness and are shown as a count (AC-E23). |
| 2026-12-10 | **Scheduling precedence** (PRD review, clarify 1): never scheduled on the test day (AC-P9); today or tomorrow is always Last-minute; a manual strategy choice sticks and automatic compression only applies without one (AC-E18, E19); a full session on the scheduled day satisfies the slot (AC-O3); email instead of push without the Android app (AC-O8). |
| 2026-12-10 | **Scope preview and content changes** (PRD review, clarify 2): page ranges are shown with the topics they cover (AC-P2); an active test re-resolves its scope at the start of each session (AC-P13). |
| 2026-12-10 | **Review sampling and pausing** (PRD review, clarify 3): sample rounded up with a minimum of 5, and a passing sample approves question, answer and rubric (AC-C18); written questions spot-checked at 20%; auto-approval pauses automatically above a 5% error rate over 20 checks (AC-C34). |
| 2026-12-10 | **Verbatim and regeneration scope** (PRD review, clarify 4): learners may see open-source wording (AC-C14, C24); regeneration only retires questions written from the run's own anchors (AC-C16). |
| 2026-12-10 | **Quality gates** (PRD review, clarify 5): grader agreement sampled to include every partial and close answer, reported by verdict, type and grade, close excluded and tracked, weekly disagreement review (AC-E9); content AI gate is meet-targets-without-regression, judged on the held-out part; production corrections go to the tuning part only (AC-C36). |
| 2026-12-10 | **Billing wording** (PRD review, clarify 6): paid-through rule stated (AC-A3) and used for cancelling, including immediate cancellation while Overdue or Suspended (AC-A22); ontology updated for one subscription per product for life and replaceable payment mandates; offer discounts are a fixed price for the period and once per product per brand (AC-A32, A34). |
| 2026-12-10 | **Parent authority** (PRD review, clarify 7): automatic linking only on a verified email (AC-A1b); account owner and other parents, second-parent invitations from the start (AC-A1c); re-authentication for sensitive actions (AC-A1d). Tech stack's "explicit linking" replaced. |
| 2026-12-10 | **Brand and language** (PRD review, clarify 8): language lives on the brand membership, and Slaag is Afrikaans only (AC-X4); language subjects use their own language (AC-X5); explanations follow the resolved language (AC-X7); what is shared across brands and what is per brand (AC-B5a). |
| 2026-12-10 | **Marketing measurement** (PRD review, clarify 9): last tagged touch within 30 days, same-device linking only (AC-M4); Overdue in the active audience and Cancelling in the cancelled audience (AC-M7); weekly spend script first, daily import by full launch (AC-M9). |
| 2026-12-10 | **Success metrics confirmed** (PRD review, clarify 10): goals, not release gates; NPS survey timing and minimum responses (AC-L3); 60% and 70% targets decided with their definitions (AC-L4). |
| 2026-12-10 | **Low-end, interrupted and accessible use** (PRD review, clarify 11): measurable performance on a reference phone (AC-G7); what the 5 MB covers (AC-G8); interruptions on Android and web (AC-G8a); accessibility baseline (AC-G8b) and skippable, reduce-motion celebrations (AC-G3). |
| 2026-12-10 | **Credits reward the work** (PRD review, clarify 12): credits for completing sessions, streaks and entering post-test results; none for adding a test or finishing early; self-reported marks unverified and used only in aggregate (AC-G4). |
| 2026-12-10 | **School setup** (PRD review, clarify 13): school list imported once from the owner's spreadsheet with provinces; choosing a school is required, after choosing the province (AC-A18); "Other" captures an unlisted school for staff to consider (AC-A19); province no longer asked for separately (AC-A6). |

## Interview Transcript
<details>
<summary>Full Q&A (Round 0 + 20 rounds)</summary>

### Round 0 — Topology
User described Slaag Group, the year-1 parent test/exam-prep business, accounts and subscription, child setup with textbooks, test/exam entry, prep sessions and their techniques, LLM-graded written answers, post-test ratings, parent logging and gamification. 6 parts locked; schools/curators/tutors, English and non-education products deferred.

### Round 1
**Q:** Content source? **A:** AI draft + teacher approval. **Ambiguity:** 52%
### Round 2
**Q:** Smaller launch engine? **A:** No, all techniques. **Ambiguity:** 49%
### Round 3
**Q:** Alert channels? **A:** Email + push via store apps; no WhatsApp. **Ambiguity:** 47%
### Round 4 (Contrarian)
**Q:** CAPS bank vs textbook-specific? **A:** Hybrid. **Ambiguity:** 45%
### Round 5
**Q:** Engine launch bars? **A:** Accepted. **Ambiguity:** 41%
### Round 6 (Simplifier)
**Q:** What are credits? **A:** In-app only + parent reward goals. **Ambiguity:** 38%
### Round 7
**Q:** Launch coverage? **A:** Gr 4–7 content subjects, 2–3 textbooks. **Ambiguity:** 34%
### Round 8 (Ontologist)
**Q:** Lasting mastery as the core? **A:** No, each test stands alone. **Ambiguity:** 32%
### Round 9
**Q:** Child access on shared devices? **A:** PIN switcher flow. **Ambiguity:** 30%
### Round 10
**Q:** Oversight rules? **A:** Accepted. **Ambiguity:** 27%
### Round 11
**Q:** Pricing and payments? **A:** Flat family fee, ≤ 3 kids, PayFast onsite + card update. **Ambiguity:** 24%
### Round 12
**Q:** Scheduling rules? **A:** Simpler: one suggestion at a time. **Ambiguity:** 21%
### Round 13
**Q:** Child UX criteria? **A:** Accepted. **Ambiguity:** 18% → spec written; user chose "Refine further".
### Round 14
**Q:** Web-only checkout, no purchase UI in the apps? **A:** Yes. **Ambiguity:** 18%
### Round 15
**Q:** Two-step grader? **A:** Yes. **Ambiguity:** 17%
### Round 16
**Q:** Next-session suggestion rules? **A:** Accepted. **Ambiguity:** 16%
### Round 17
**Q:** Pilot + launch + KPIs? **A:** Closed pilot January 2027, production February 2027; NPS ≥ 40 confirmed. **Ambiguity:** 15%
### Round 18
**Q:** Account lifecycle? **A:** Accepted. **Ambiguity:** 14%
### Round 19
**Q:** Content back office? **A:** Accepted. **Ambiguity:** 12%
### Round 20
**Q:** Province reporting-only? **A:** Expanded: the parent picks the child's school from ~2,000 preloaded schools, or enters a new name. **Ambiguity:** 12%
</details>
