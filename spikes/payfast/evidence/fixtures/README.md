# PayFast fixtures (sandbox spike, 2026-12-01)

Recorded PayFast traffic for the **provider-notification translator** and **`PaymentGateway`** contract tests ([TESTING.md](../../../../docs/logical-design/TESTING.md), adapter contract tests). Anonymised: merchant ID `10000000`, tokens `11111111-…` (subscription E2) and `22222222-…` (R0 subscription E3), test email unchanged (`spike-parent@example.com`).

- `itn-*.json`: raw ITN bodies **in the order PayFast sent the fields**, re-signed with the passphrase in the file (`fixture-passphrase`) so signature checks can run; `validateAnswer` is what PayFast's `/eng/query/validate` answered for the real one.
- `api-*.json`: Subscriptions API request and response pairs as recorded. Note `api-fetch-not-found` and `api-unpause-after-cancel`: **HTTP 200 with a failure in the body**.

Findings behind them: [docs/spikes/PAYFAST-SANDBOX-SPIKE.md › Findings](../../../../docs/spikes/PAYFAST-SANDBOX-SPIKE.md#7-findings).
