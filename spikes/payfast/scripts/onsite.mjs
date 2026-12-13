// E1–E4: create an Onsite Payments identifier (uuid) for a once-off payment or a monthly subscription,
// and write a test page that opens PayFast's onsite modal with it.
//
//   node scripts/onsite.mjs --experiment E2 --amount 87.50 --recurring 149.00 --billing-date 2027-01-02
//   node scripts/onsite.mjs --experiment E1 --amount 10.00 --once-off
import { writeFileSync, mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { randomUUID } from 'node:crypto';
import { config } from '../lib/config.mjs';
import { formSignature } from '../lib/signature.mjs';
import { save } from '../lib/evidence.mjs';

const { values: a } = parseArgs({
  options: {
    experiment: { type: 'string', default: 'E2' },
    amount: { type: 'string', default: '10.00' },
    recurring: { type: 'string', default: '149.00' },
    'billing-date': { type: 'string' },
    'once-off': { type: 'boolean', default: false },
    redirect: { type: 'boolean', default: false }, // classic redirect checkout instead of the onsite modal
    tokenise: { type: 'boolean', default: false }, // tokenisation agreement (subscription_type=2): card kept, Slaag charges ad hoc
    email: { type: 'string', default: 'spike-parent@example.com' },
  },
});

const c = config();
const ref = `spike-${a.experiment}-${randomUUID().slice(0, 8)}`;
const base = c.publicBaseUrl; // optional: without it no ITN, return or cancel URLs are sent (signature and parameter checks only)

// Field order matters for the signature: PayFast's documented order.
const fields = [
  ['merchant_id', c.merchantId],
  ['merchant_key', c.merchantKey],
  ...(base
    ? [
        ['return_url', `${base}/return?ref=${ref}`],
        ['cancel_url', `${base}/cancel?ref=${ref}`],
        ['notify_url', `${base}/itn`],
      ]
    : []),
  ['email_address', a.email],
  ['m_payment_id', ref],
  ['amount', a.amount],
  ['item_name', a['once-off'] ? 'Spike once-off' : a.tokenise ? 'Spike tokenisation agreement' : 'Spike Prep subscription'],
  ['custom_str1', ref], // our checkout reference
  ...(a['once-off']
    ? []
    : a.tokenise
    ? [['subscription_type', '2']]
    : [
        ['subscription_type', '1'],
        ['billing_date', a['billing-date'] ?? nextSecond()],
        ['recurring_amount', a.recurring],
        ['frequency', '3'], // monthly
        ['cycles', '0'], // until cancelled
      ]),
];
fields.push(['signature', formSignature(fields, c.passphrase)]);

if (a.redirect) {
  // Redirect checkout: a plain form posting the signed fields to PayFast's own payment page.
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const inputs = fields.map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('\n');
  mkdirSync('public', { recursive: true });
  writeFileSync(`public/${ref}.html`, `<!doctype html><meta charset="utf-8"><title>${ref}</title>
<p>${ref}: amount ${a.amount}${a['once-off'] ? '' : a.tokenise ? ', tokenisation agreement' : `, then ${a.recurring} monthly`} (redirect checkout)</p>
<form action="${c.processHost}/eng/process" method="post">
${inputs}
<button type="submit">Pay on PayFast</button>
</form>`);
  save(a.experiment, 'redirect-form', { request: Object.fromEntries(fields.filter(([k]) => k !== 'merchant_key')) });
  console.log(`Redirect checkout page: ${base ? `${base}/pages/${ref}.html` : `public/${ref}.html`}`);
  process.exit(0);
}

const body = new URLSearchParams(fields).toString();
const res = await fetch(`${c.processHost}/onsite/process`, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body,
});
const text = await res.text();
const evidence = save(a.experiment, 'onsite-process', {
  request: Object.fromEntries(fields.filter(([k]) => k !== 'merchant_key')),
  status: res.status,
  response: text,
});
console.log(`HTTP ${res.status}: ${text}\nSaved ${evidence}`);

let uuid;
try { uuid = JSON.parse(text).uuid; } catch { /* not JSON: an error page */ }
if (uuid && base) {
  mkdirSync('public', { recursive: true });
  const engine = `${c.processHost}/onsite/engine.js`;
  writeFileSync(`public/${ref}.html`, `<!doctype html><meta charset="utf-8"><title>${ref}</title>
<script src="${engine}"></script>
<p>${ref}: amount ${a.amount}${a['once-off'] ? '' : `, then ${a.recurring} monthly`}</p>
<button onclick="window.payfast_do_onsite_payment({uuid:'${uuid}'}, r => document.body.append(' result: ' + JSON.stringify(r)))">Pay</button>`);
  console.log(`Test page: ${base}/pages/${ref}.html`);
}

function nextSecond() {
  const d = new Date();
  const n = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + (d.getUTCDate() >= 2 ? 1 : 0), 2));
  return n.toISOString().slice(0, 10);
}
