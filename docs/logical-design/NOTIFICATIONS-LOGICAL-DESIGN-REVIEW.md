# Notifications logical design review

> **Status 2026-12-27: all 14 findings settled with the owner** as N21–N34 in [NOTIFICATIONS-CONTEXT.md](NOTIFICATIONS-CONTEXT.md#11-decisions-and-open-points) (Billing: B15, B16). Each finding notes its outcome. Nothing is built or tested yet.

**Recommendation — proceed with the catalogue and queue design. Resolve findings 1–3 before building the sign-in email path.** The first release depends on a verification link surviving worker failure without exposing the recipient or replaying an obsolete message. Billing and deletion need additional agreements between contexts before step 2.

This is a functional and technical review of the proposed design at `6abc5f4`. References below use line numbers in that revision. The proposed tests are acceptance criteria. No provider behaviour or running implementation was tested.

| Source | Review focus |
|---|---|
| [Context][C] | Catalogue, recipients, lifecycle, ownership and decisions N1–N20 |
| [Module][M] | Ports, persistence, worker, routes, dependencies and test plan |
| [PRD][P] | Parent and child journeys, timing, billing, deletion and brand isolation |
| [Tech stack][T] | PostgreSQL, worker, SES/SNS, FCM, Android, web and localisation |
| [Architecture][A] | Context boundaries, outbox, invariants, capacity and staging |

P1 findings require a decision before building the affected path. P2 findings need validation before that capability ships. The proposed changes below are review recommendations. The owner's decisions O-N1–O-N4 stand.

## What fits the requirements

| Area | Assessment |
|---|---|
| Parent oversight | Child-only assessment triggers, separate parent and child reminders, independent channel mutes and a single parent email cover AC-O1, O2, O7 and O8 at routing level. The push-only exception at session time is deliberate. Web reminders come from Prep on open. The dashboard (O6) belongs outside delivery. See Context 119–131, 158–162 and Tech stack 392–394. |
| Boundaries | The catalogue centralises routing (S7). Separate Notices and Deliveries let one phone fail independently. Event handlers record intent and the worker sends from PostgreSQL. Keep these choices. Architecture 593, 607 and 878 supersede the historical public notify operation. Tech stack 427 and 499 agree with N4. |
| Branding and content | Per-brand FCM projects, verified senders, shared Paraglide keys and a separate React Email package fit AC-X1, X4, X6 and B1. Preserve the template coverage and import checks in Module 194–217 and 276–295. Check brand, language, destination domain and sender together. |
| Scope and staging | The catalogue covers portion progress, strategy changes, insufficient time and the first usage breach. Prep still owns the child's explanation under AC-E19 and the missed-session decision. Usage Limits must publish the first breach atomically (Architecture 550, 629). The digest is due at launch. D4 and D8 explicitly defer the retention warning and discount notices. |

## P1 · Step 1 · Sign-in and email delivery

### 1. The feedback inbox retains addresses and can discard later outcomes

Context 36, 225, 285, 295–296 and N12 promise no stored address. Module 23, 238–243 and 303 retain the raw body for 30 days and exempt it from the privacy test. That leaves personal data outside the described erasure path (AC-A17). Also, “provider message ID” is ambiguous. If it means the SES mail ID, a send event can suppress a later bounce or complaint for the same email. Tech stack 499 requires all four event kinds.

Verify the SNS signature and topic on the original bytes, then store only the required fields. Deduplicate SNS publications separately from correlating the SES mail and internal delivery. Derive the blocked-address hash from the actual affected destination before discarding the payload. Keep suppression independent of delivery state and define its retention. Acknowledge after durable intake and ensure a worker can recover unprocessed rows after a crash.

**Acceptance test.** Replay the same SNS publication twice, then send a distinct bounce for the same mail after the User changes address. Block only the original destination. Repeat with a complaint and verify the essential-email exception. Search the inbox, jobs, traces and logs for the original address and link.

**Settled 2026-12-27 (N21):** accepted. Reports are reduced to the needed fields on arrival; blocked-address hashes are kept for 12 months.

### 2. Feedback can arrive before the worker records its result

Context 186–198, 225 and 413 allow confirmation only from Unconfirmed. SES can accept the email and report it while the row is Sending. If the worker then dies, the report may already be processed when the lease expires. A retry can duplicate the email. A late success after billing's 15-minute wait can also leave an accepted email eligible for staff resend (Module 175–192, 298–299).

Persist acceptance evidence by delivery and attempt. Reconcile it on lease expiry, before retry and before staff resend. Preserve separate facts for provider acceptance and subsequent non-delivery. Make Identity cleanup repeatable after feedback-driven success or final failure, with the N18 exception for deletion. Give the inbox processor and worker a shared rule for concurrent updates.

**Acceptance test.** Deliver feedback before the send returns, kill the worker before its second transaction, then expire the lease. Require one provider call, a confirmed delivery and completed Identity cleanup. Repeat with feedback after the billing timeout and ensure staff cannot resend a known acceptance.

**Settled 2026-12-27 (N22):** accepted.

### 3. A lease covers more than the provider call

Module 180–191 compares the 60-second lease with a 15-second send. Reads, rendering and process pauses also consume the lease. The conditional outcome write cannot stop an expired worker calling SES. Conversely, a crash immediately after claim can put an unsent billing email into manual review. Context 196, 274 and 412 leave these cases indistinguishable.

Bound the whole attempt. Revalidate ownership and remaining time before dispatch, renew or abandon the claim as needed, and persist when dispatch may have begun. Recover clearly pre-dispatch failures safely. Apply N6 to ambiguous sends. Bound read retries with backoff and a deadline, including held deliveries whose validity source is unavailable. Document the residual ambiguity of an external call.

**Acceptance test.** Pause a loader beyond lease expiry, let another worker recover the row and resume the first. The expired worker must make no provider call. Separately lose the response after provider acceptance and exercise finding 2.

**Settled 2026-12-27 (N23):** accepted, with the remaining duplicate risk documented.

## P1 · Step 2 · Billing and deletion

### 4. Billing deadlines are measured from the wrong events

AC-A14 permits up to a day from the failed attempt. A check may already use much of that day before the 24-hour retry window starts. AC-A39 requires 30 days from the email to the effective billing date. Architecture 184 and 562 schedule the change, while Context 139, 163, 170 and 269 allow 72-hour staleness and give Billing no send confirmation. An email accepted a day after scheduling can leave only 29 days' notice.

Carry the failure time and deadline. Agree what counts as emailed, how Billing obtains that evidence and how it postpones or escalates an unconfirmed fee change. A narrowly scoped outcome event would require revising §4.5 and the database grants in Module 221. Keep the account page, email date and provider change consistent.

**Acceptance test.** Delay the overdue check by 23 hours. Report a missed deadline instead of treating a further day as available. Schedule a fee change exactly 30 days ahead, then delay, block or lose the email. No affected account should be charged early.

**Settled 2026-12-27 (N24, Billing B15):** accepted, with fee change emails at least 37 days ahead and the old fee kept until there is proof.

### 5. A unique Notice cannot guarantee a single billing email

AC-A14–A15 and Architecture invariant 5 (540) require one overdue and one suspension email per episode. Event IDs protect against relay replay. They do not cover two distinct events for the same episode or a manual resend after lost feedback. Context 246, 347–349 and N6 permit the latter. Module 299 promises more than the proposed sender can prove. The only Billing read is access, which cannot distinguish Overdue from recovered Active for a queued reminder (Context 269).

Have Billing identify the episode and kind and guarantee unique intent. Define how to invalidate obsolete notices and resolve the web reactivation destination without persisting a secret link. Disable automatic provider retries for ambiguous sends unless proven idempotent. Decide whether an unresolved acceptance must remain withheld or whether the owner accepts duplicate risk. Align staff permissions, audit evidence and the invariant with that decision.

**Acceptance test.** Replay an event, publish a second ID for the same episode, recover before dispatch and start a new episode. Verify suppression within each episode and eligibility in the next. Exercise a lost response with no feedback and a staff resend request.

**Settled 2026-12-27 (N25, Billing B16):** accepted; an administrator may resend when the outcome is unknown.

### 6. The two deletion emails can arrive out of order or never be sent

AC-A17 requires immediate acknowledgement and a final email when all steps finish. Context 140–141 and 351–355 start the first on Identity completion. Independent queues allow the final message to finish the shared address before the first uses it. After seven days even the final address is gone. A staff flag does not fulfil the email requirement. Module 112 and 191 also need the same cleanup exception.

Have Account define the start signal, ordering, completion evidence from each participant and recovery when a step stalls. Coordinate the sealed address lifetime with Identity and Marketing. Specify a bounded, approved fallback for overdue deletion and prevent a late “being deleted” message after completion. Reconcile the event fields with Architecture 156.

**Acceptance test.** Complete deletion before the first worker runs, reverse event order, crash during cleanup and delay audience removal beyond day seven. Check message order, staff visibility, eventual disposal and no premature release of the address.

**Settled 2026-12-27 (N26):** accepted, with the address kept for at most 30 days. Identity's built 7-day setting changes when the deletion emails are built.

### 7. Erasure can recreate account data or remove another account's settings

Context 216, 239–240 and 352 assume no remaining audience stops late events. RecordNotice writes before resolving the audience, so it can recreate the identifiers that Module 304 expects to be absent. Invitations use held addresses outside normal parent membership checks. Mutes and registrations are keyed by User and brand (Module 234–236). AC-A17 also allows a parent to remain on another account.

Serialize erasure and notice creation using a local deletion marker or equivalent replay guard scoped to the account and brand. Define its retention against the replay window and explicitly allow the deletion notices. Invalidate queued invitations and recheck pending work. Use Account's surviving membership information to distinguish account rows, shared preferences, live registrations and global User removal.

**Acceptance test.** Race planning and erasure, replay an invitation and a Prep event after cleanup, then repeat erasure. No ordinary notice or send should survive. The same parent's other account and second brand must retain their own settings and deliveries.

**Settled 2026-12-27 (N27):** accepted, with the marker kept for 90 days.

## P1 · Steps 3–5 · Families and staff

### 8. The digest key merges two brands

AC-B5a shares the account across brands. AC-X4 and B6 separate language and presentation. Context 93, 218 and N16 plus Module 72 key the digest by week and account. The first brand can therefore suppress the second. The proposed Prep read also lacks explicit brand scope (Context 268).

Use brand membership and local ISO week-year for enumeration, uniqueness and content reads. Resolve access, children, language, sender, links and mutes in that scope. Define the reporting cutoff for Sunday 18:00 and whether Monday retries count as late under AC-O5.

**Acceptance test.** Run the scheduler twice across a year boundary for one account with two brands, different plans and a mute on only one brand. Verify one eligible email per parent per brand and no mixed figures.

**Settled 2026-12-27 (N28):** accepted; week Sunday 18:00 to 18:00, target 20:00, late until Monday 12:00.

### 9. Completion alerts need an authorised tap destination

AC-O4 and O-N1 require first name and score in push, with weak topics and the suggested next step in email and on tap. Context 263 and 297 provide an opens field and lock-screen rule. Module 202, 210 and 264 describe text and channels without specifying the destination, access check or shared-device behaviour. A notification can outlive the parent's membership.

Specify an opaque session reference, brand routing and a fresh parent authorisation check on open. Keep sensitive detail out of push data and previews. Define how child mode, sign-out, revocation and expired access return safely. Include the Google disclosure required by PRD 572.

**Acceptance test.** Inspect the FCM payload, locked phone, email and authenticated result screen. Tap after parent removal, during child mode and in a different brand. No unauthorised detail should appear.

**Settled 2026-12-27 (N29):** accepted. A name and score readable on an unlocked phone is accepted.

## P2 · Validation before release

| Finding and evidence | Required clarification and acceptance test |
|---|---|
| **10. Five-minute alerts compete with reminders.** AC-O1, O4, E7a, Architecture 36, 561, Context 166, 217 and Module 192. A 24-hour expiry is not a five-minute service target. | Measure event-to-provider latency per channel and separately observe delivery where possible. Replay 9,000 pushes over the proposed 90 seconds (100/s average) alongside assessment edits, completions, verification and digest traffic. Track oldest due item and loop heartbeats even when pg-boss is healthy. Report missed deadlines and define the offline completion clock. |
| **11. Prep needs precise slot semantics.** AC-O2–O3, E16, E18–E19, E25, Context 125–130, 268, 311 and 340–344. | Contract with Prep for a stable slot revision. Move a slot away and back to the original time. Only the current revision may fire. Test a full early session, partial practice, a start just before two hours, a limit-blocked start and delayed sync. Verify mastery and next portion in progress updates, a suggested switch for a manual plan and no parent alert for the parent's own switch. |
| **12. One-click unsubscribe cannot depend on a URL fragment.** Context 231, 271 and N17, Module 217 and 249–251. Mail clients omit fragments from HTTP requests. | Separate the human confirmation page from a scoped one-click POST endpoint that receives its token server-side. Redact tokens from logs. Test a scanner GET, repeated POST and a forwarded link. Only that User's digest email in that brand may change. |
| **13. Staff and device authority can change.** Context 96, 161, 232–238 and 307, Module 235–236, 301. | Recheck the specific audience at send time, including owner status and active staff permission. Rotate a token shared by siblings, deliver a delayed invalid-token result for the old value and revoke one link. Keep the other current registration. Test a removed curator and a parent who remains a member but lacks billing authority. |
| **14. Support cannot explain every omission.** Context 217, 246–254, Module 225–239. Planning subtracts mutes before creating a Delivery. A blocked essential can be Dropped and absent from failedEssentials. | Define minimal planning outcomes and which blocked or stale essential messages require intervention. Record operator, reason and outcome for resend and unblock. Test a muted channel, no eligible address and a bounced verification followed by support recovery. Keep history free of message text and secrets. |

**Settled.** Finding 10, 2026-12-27 (N30): accepted; the clock starts when the server learns of the event.
Finding 11, 2026-12-27 (N31): accepted, as requirements for Prep's design.
Finding 12, 2026-12-27 (N32): accepted; a forwarded digest can unsubscribe the parent, which is harmless and undoable.
Finding 13, 2026-12-27 (N33): accepted; a waiting billing email goes to the new owner.
Finding 14, 2026-12-27 (N34): accepted.

## Decisions and release evidence

- **Before step 1**, add the crash and privacy tests above to Module 307–326. Confirm SES production access, rate, event tags and feedback latency. Run the real Identity verification flow with PostgreSQL, a fake sender and the SES sandbox.
- **Before step 2**, agree the billing and deletion contracts with Account, Billing and Identity. Record any change to the at-most-once policy, delivery evidence or retention in the decision log.
- **Before pilot and launch**, run the Android and burst tests, verify first-breach staff delivery and exercise the digest restart path. Keep O-N6's one alert per edit as the baseline. Assign responsibility for the AC-C39 notify list (O-N5) separately from the decision on when to send availability emails.

[C]: https://github.com/GioBondfire/Slaag/blob/6abc5f464c0dd622c6b2d8bf5bfcd0383f3dbaae/docs/logical-design/NOTIFICATIONS-CONTEXT.md
[M]: https://github.com/GioBondfire/Slaag/blob/6abc5f464c0dd622c6b2d8bf5bfcd0383f3dbaae/docs/logical-design/NOTIFICATIONS-MODULE-STRUCTURE.md
[P]: https://github.com/GioBondfire/Slaag/blob/6abc5f464c0dd622c6b2d8bf5bfcd0383f3dbaae/docs/PRD.md
[T]: https://github.com/GioBondfire/Slaag/blob/6abc5f464c0dd622c6b2d8bf5bfcd0383f3dbaae/docs/TECH-STACK.md
[A]: https://github.com/GioBondfire/Slaag/blob/6abc5f464c0dd622c6b2d8bf5bfcd0383f3dbaae/docs/logical-design/ARCHITECTURE.md
