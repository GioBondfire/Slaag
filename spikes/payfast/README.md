# PayFast sandbox spike harness

Throwaway code for [docs/spikes/PAYFAST-SANDBOX-SPIKE.md](../../docs/spikes/PAYFAST-SANDBOX-SPIKE.md). Not production code: it lives outside `packages/` and is deleted (or kept as fixtures only) after the spike.

**Unverified:** the signature rules, field order, API paths and source hosts follow PayFast's public developer docs as we understand them. Confirming them is question Q12 of the spike.

## Where to run it
On a machine that can reach `sandbox.payfast.co.za` and `api.payfast.co.za` **and** that PayFast can reach over HTTPS for ITNs: the staging VPS (preferred), or a developer machine behind a tunnel. Node 22, no dependencies.

## Credentials
Environment variables only, never in files committed to the repo:

| Variable | Value |
|---|---|
| `PAYFAST_MODE` | `sandbox` (default) or `live` (only for the optional live test). Picks which credentials below are read |
| `PAYFAST_SANDBOX_MERCHANT_ID` | Sandbox merchant ID |
| `PAYFAST_SANDBOX_MERCHANT_KEY` | Sandbox merchant key |
| `PAYFAST_SANDBOX_PASSPHRASE` | Sandbox salt passphrase |
| `PAYFAST_LIVE_MERCHANT_ID`, `PAYFAST_LIVE_MERCHANT_KEY`, `PAYFAST_LIVE_PASSPHRASE` | Live merchant credentials: **only on a trusted machine, never in a cloud environment's variables** |
| `SPIKE_PUBLIC_BASE_URL` | Base address where `itn-receiver.mjs` is reachable, e.g. `http://203.0.113.10:8081` |

In a Claude Code cloud environment, set the `PAYFAST_SANDBOX_*` variables in the environment's settings (Edit → Environment variables); new sessions pick them up.

A local `.env` file is git-ignored if you prefer one (`set -a; . ./.env; set +a`).

## Running
```bash
# 1. Receiver (keep running; behind HTTPS on SPIKE_PUBLIC_BASE_URL)
PORT=8787 node scripts/itn-receiver.mjs              # FAIL_FIRST=1 to answer 500 once (E1 retries)

# 2. Checkouts: prints a test page URL; open it in a browser and pay with the sandbox wallet/card
node scripts/onsite.mjs --experiment E1 --once-off --amount 10.00
node scripts/onsite.mjs --experiment E2 --redirect --amount 7.45 --recurring 149.00   # classic redirect checkout; works when the page and notify_url are plain HTTP
node scripts/onsite.mjs --experiment E12t --redirect --tokenise --amount 0.00   # tokenisation agreement: card kept, charges via api.mjs adhoc
node scripts/onsite.mjs --experiment E2 --amount 87.50 --recurring 149.00 --billing-date 2027-01-02
node scripts/onsite.mjs --experiment E3 --amount 0.00 --recurring 149.00   # then 1.00, 2.00, 5.00

# 3. Subscriptions API with the token from the E2 ITN
node scripts/api.mjs ping
node scripts/api.mjs fetch  <token> --experiment E6
node scripts/api.mjs update <token> --amount 16900 --experiment E7
node scripts/api.mjs pause  <token> --experiment E9   # then unpause
node scripts/api.mjs cancel <token> --experiment E10
node scripts/api.mjs adhoc  <token> --amount 4500 --experiment E12
```
Card update (E8): open `https://sandbox.payfast.co.za/eng/recurring/update/<token>?return=<SPIKE_PUBLIC_BASE_URL>/return` in a browser.

## Evidence
Every request, response and ITN is saved in `evidence/raw/` (git-ignored, may hold personal data). After the spike, copy anonymised files to `evidence/fixtures/` for the translator and `PaymentGateway` contract tests.

**Behind an HTTPS proxy** (e.g. a Claude Code cloud session): Node's built-in `fetch` ignores `HTTPS_PROXY` unless you run with `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21), plus `NODE_EXTRA_CA_CERTS` if the proxy uses its own certificate authority.
