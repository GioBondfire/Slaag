# Identity development review

Reviewed the device-linking and browser hand-over paths in [PR #13](https://github.com/GioBondfire/Slaag/pull/13) at `be6b0ef`. The cited files matched GitHub `main` at review time. Decision numbers refer to [Identity & Access](IDENTITY-CONTEXT.md) on that branch.

**Recommendation** — Resolve the parent-removal race before connecting Account. Address the browser findings before enabling the family screens.

## 1. High — An in-flight code issue can outlast parent removal (I54)

In `packages/core/src/identity/application/use-cases/devices/`, `issue-link-code.ts:18–36` checks the parent actor captured at request start. The transaction locks the child and checks only the child's eligibility. Meanwhile, `cancel-removed-parent-codes.ts:11–23` scans existing codes and visits only children found in that scan. If the scan completes before the issue commits, the new code survives removal. A late issue can also supersede another parent's valid code. First redemption checks the child and code but never the issuer's current membership (`redeem-link-code.ts:57–88`).

Coordinate issuance and removal using a membership version or a shared lock with a current membership check. Reject first redemption of a code from an ended membership, even after the parent rejoins. Keep already linked devices working.

**Regression test** — Pause issuance after resolving the actor, complete removal and its handler with no open codes, then resume. Verify that no usable code remains and that an existing link still works.

## 2. High — Removing one child can end a sibling's browser session and erase unsent work (I55, I57, I64)

A hand-over covers multiple children. When A leaves the account, renewal for A returns `notLinked` even if B remains eligible (`packages/core/src/identity/application/use-cases/sign-in/renew-hand-over-access.ts:21–29`). The web adapter clears both shared cookies (`apps/web/src/server/identity/web.ts:37–38`). B's next renewal now lacks a hand-over token. The server returns `clearChildData` and the browser calls `clearEverything(B)` (`apps/web/src/server/identity/operations.ts:50–55`, `apps/web/src/client/child-mode/linked-child.ts:86–100`).

Distinguish a refusal for one child from the end of the entire hand-over internally. Preserve a still-valid hand-over for eligible siblings and avoid clearing another child's active session.

**Regression test** — Use a shared browser cookie jar for A and B. Remove A, renew A, apply the response cookies, then renew B. B must still be able to sync, with no deletion of B's local data.

## 3. Medium — Retyping a code can break recovery after a lost response (I58)

`apps/web/src/client/child-mode/linked-child.ts:43–52` compares raw text. The server normalises case, whitespace and hyphens (`packages/core/src/identity/domain/devices/link-code.ts:9–12`). After a successful redemption whose response was lost, typing `k7qm2xrp` instead of `K7QM-2XRP` replaces the pending key. The server requires the original key for recovery (`redeem-link-code.ts:66–70`), so the browser loses access to the link it just created.

Use the same canonical code for storing and matching pending attempts. Extend `child-mode.test.ts:67–80` to retry with different formatting and assert that the original public key and link are reused.

## 4. Medium — Failed local deletion is never retried (I57, I64)

In `apps/web/src/client/child-mode/linked-child.ts:61–71`, the last revoked link is removed before `clearEverything` finishes. A storage failure or closed tab leaves cached data behind. On retry the link list is empty, so the length guard skips cleanup permanently.

Record pending cleanup durably when removing the last link. Retry it on startup and clear the marker after success. Recheck for a new valid link before deleting data.

**Regression test** — Fail the first cleanup, reopen with the same store, and verify cleanup runs again for that child alone. Include a case where another valid link remains.

## Verification

Findings 1 and 2 follow from tracing the code. For 3 and 4, an isolated Node 24 harness ran the browser client with a fake API and store. The server parser returned the same code for both spellings while the client submitted different public keys. After a simulated deletion failure, two sign-in attempts produced only one cleanup call. The checkout used during review predated the implementation, so the full project, database and browser suites were not run.
