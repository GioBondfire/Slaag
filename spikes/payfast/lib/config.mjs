// Reads PayFast settings from the environment. Never hard-code credentials.
const required = ['PAYFAST_MERCHANT_ID', 'PAYFAST_MERCHANT_KEY', 'PAYFAST_PASSPHRASE'];

export function config() {
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`Missing environment variables: ${missing.join(', ')} (see spikes/payfast/README.md)`);
  }
  const sandbox = (process.env.PAYFAST_MODE ?? 'sandbox') === 'sandbox';
  return {
    merchantId: process.env.PAYFAST_MERCHANT_ID,
    merchantKey: process.env.PAYFAST_MERCHANT_KEY,
    passphrase: process.env.PAYFAST_PASSPHRASE,
    sandbox,
    processHost: sandbox ? 'https://sandbox.payfast.co.za' : 'https://www.payfast.co.za',
    apiHost: 'https://api.payfast.co.za',
    publicBaseUrl: process.env.SPIKE_PUBLIC_BASE_URL, // HTTPS base where the ITN receiver is reachable
  };
}
