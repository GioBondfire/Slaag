// E6–E12: PayFast Subscriptions API calls, each saved as evidence.
//
//   node scripts/api.mjs ping
//   node scripts/api.mjs fetch   <token>
//   node scripts/api.mjs update  <token> --amount 16900 [--run-date 2027-02-02]   (amount in cents)
//   node scripts/api.mjs pause   <token> | unpause <token> | cancel <token>
//   node scripts/api.mjs adhoc   <token> --amount 4500 --item "Spike ad hoc"
import { parseArgs } from 'node:util';
import { config } from '../lib/config.mjs';
import { apiSignature } from '../lib/signature.mjs';
import { save } from '../lib/evidence.mjs';

const { positionals: [action, token], values: o } = parseArgs({
  allowPositionals: true,
  options: { amount: { type: 'string' }, 'run-date': { type: 'string' }, item: { type: 'string' }, experiment: { type: 'string', default: 'api' } },
});
const c = config();

const routes = {
  ping: ['GET', '/ping'],
  fetch: ['GET', `/subscriptions/${token}/fetch`],
  pause: ['PUT', `/subscriptions/${token}/pause`],
  unpause: ['PUT', `/subscriptions/${token}/unpause`],
  cancel: ['PUT', `/subscriptions/${token}/cancel`],
  update: ['PATCH', `/subscriptions/${token}/update`],
  adhoc: ['POST', `/subscriptions/${token}/adhoc`],
};
if (!routes[action] || (action !== 'ping' && !token)) {
  console.error('Usage: node scripts/api.mjs <ping|fetch|pause|unpause|cancel|update|adhoc> <token> [options]');
  process.exit(1);
}
const [method, path] = routes[action];

const body = {};
if (action === 'update') { if (o.amount) body.amount = o.amount; if (o['run-date']) body.run_date = o['run-date']; }
if (action === 'adhoc') { body.amount = o.amount; body.item_name = o.item ?? 'Spike ad hoc'; }
// JSON numbers for amounts (PayFast expects cents as an integer); the signature uses the same digits
const jsonBody = Object.fromEntries(Object.entries(body).map(([k, v]) => [k, k === 'amount' ? Number(v) : v]));

const headers = { 'merchant-id': c.merchantId, version: 'v1', timestamp: new Date().toISOString().slice(0, 19) };
headers.signature = apiSignature({ ...headers, ...body }, c.passphrase);

const url = `${c.apiHost}${path}${c.sandbox ? '?testing=true' : ''}`;
const res = await fetch(url, {
  method,
  headers: { ...headers, ...(Object.keys(body).length ? { 'content-type': 'application/json' } : {}) },
  body: Object.keys(body).length ? JSON.stringify(jsonBody) : undefined,
});
const text = await res.text();
const file = save(o.experiment, action, { method, url, body, status: res.status, response: tryJson(text) });
console.log(`HTTP ${res.status}\n${text}\nSaved ${file}`);

function tryJson(t) { try { return JSON.parse(t); } catch { return t; } }
