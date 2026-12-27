# Notifications implementation review

Reviewed `1ce116a` against [the context design](NOTIFICATIONS-CONTEXT.md) and [implementation notes](NOTIFICATIONS-IMPLEMENTATION.md). The first two findings affect the active email path. The remaining three concern features that are still disabled. Paths below are relative to `packages/core/src/notifications/`.

## 1. High — Concurrent reports can weaken a permanent address block

`application/use-cases/sending/record-email-feedback.ts` locks each report and delivery separately. Two deliveries to the same address can therefore read the same initial block state. In `adapters/outbound/drizzle-repositories/settings.ts:46`, the upsert overwrites both reason and timestamp with values computed before the write. If a complaint commits after a permanent bounce, essential mail can resume to a nonexistent address. An older report can also shorten retention (N21).

Merge the reason and timestamp atomically in the PostgreSQL conflict update. Preserve `doesNotExist` if either value has it and take the latest report time. Test two transactions for different deliveries sharing a hash, with both commit orders. Essential mail must stay blocked for the full retention period.

## 2. Medium — A message can expire during preparation

`application/use-cases/sending/still-worth-sending.ts:28` checks expiry before the audience reads, content lookup and rendering. At `application/use-cases/sending/send-due-deliveries.ts:114`, a valid worker lease still permits dispatch after the notice expires. A slow render near the cutoff can send a stale sign-in email.

Recheck expiry under the delivery lock after settling any known acceptance and before marking dispatch. Use the normal stale drop and address cleanup. Advance a fake clock across the cutoff during rendering while keeping the lease valid. Assert zero provider calls and a recorded stale drop.

## 3. High — A returning owner can lose the billing email and its outcome

In `application/use-cases/sending/send-due-deliveries.ts:168–172`, an ownership change drops the current delivery as replaced and ignores the result of adding its successor. If ownership goes from A to B and back to A before either send, A's dropped row still occupies the unique delivery key. The insert in `adapters/outbound/drizzle-repositories/deliveries.ts` returns false. Both rows are now dropped, and both suppressed the fee change outcome because they assumed a replacement existed (N24, N33).

Check the insert result before declaring a replacement. If there is no viable successor, record a failure visible to staff and report non-delivery to Billing. Test A → B → A and require either a viable delivery for A or an explicit failure with a Billing outcome.

## 4. High — Token refresh crosses brand boundaries

`adapters/outbound/drizzle-repositories/settings.ts:32` updates every registration matching the client-supplied installation ID. The unique key includes brand, yet this update omits it. When two brands share an ID, refreshing one overwrites the other's token and permission. The other brand can lose push delivery or send to the wrong installation.

Scope the update by brand and installation, and verify installation ownership before changing other users' registrations. Test two brands with the same installation ID and two siblings in one brand. Only the siblings in the refreshed brand should change.

## 5. Medium — An old digest link can recreate erased preferences

`application/use-cases/parents/mute-from-email.ts` writes a mute for any valid signed claim. Tokens never expire. After `eraseUserNotifications` or removal of the last brand membership deletes the preferences, a later POST recreates a row containing the erased user ID and brand (N27, N32).

Keep old links usable for current recipients. Return the same success response without writing for erased users or departed members. Coordinate the check and write with erasure. Test an old link after each deletion path and confirm that no mute remains.
