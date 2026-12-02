// Reads PayFast settings from the environment. Never hard-code credentials.
// The mode picks the variable names, so sandbox and live credentials can't be mixed up:
//   PAYFAST_MODE=sandbox (default) → PAYFAST_SANDBOX_MERCHANT_ID, PAYFAST_SANDBOX_MERCHANT_KEY, PAYFAST_SANDBOX_PASSPHRASE
//   PAYFAST_MODE=live              → PAYFAST_LIVE_MERCHANT_ID,    PAYFAST_LIVE_MERCHANT_KEY,    PAYFAST_LIVE_PASSPHRASE
export function config() {
  const mode = process.env.PAYFAST_MODE ?? 'sandbox';
  if (mode !== 'sandbox' && mode !== 'live') throw new Error(`PAYFAST_MODE must be "sandbox" or "live", not "${mode}"`);
  const prefix = `PAYFAST_${mode.toUpperCase()}_`;
  const names = { merchantId: `${prefix}MERCHANT_ID`, merchantKey: `${prefix}MERCHANT_KEY`, passphrase: `${prefix}PASSPHRASE` };
  const missing = Object.values(names).filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`Missing environment variables for ${mode}: ${missing.join(', ')} (see spikes/payfast/README.md)`);
  }
  const sandbox = mode === 'sandbox';
  return {
    mode,
    merchantId: process.env[names.merchantId],
    merchantKey: process.env[names.merchantKey],
    passphrase: process.env[names.passphrase],
    sandbox,
    processHost: sandbox ? 'https://sandbox.payfast.co.za' : 'https://www.payfast.co.za',
    apiHost: 'https://api.payfast.co.za',
    publicBaseUrl: process.env.SPIKE_PUBLIC_BASE_URL, // base where the ITN receiver is reachable
  };
}
