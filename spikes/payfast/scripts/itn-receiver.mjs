// ITN receiver for the spike. Run it on a host PayFast can reach over HTTPS (staging VPS or a tunnel).
// Stores every request raw, verifies it the way production will, and serves the onsite test pages.
//
//   PORT=8787 node scripts/itn-receiver.mjs            normal: answers 200
//   FAIL_FIRST=1 node scripts/itn-receiver.mjs         E1: answers 500 to the first ITN to observe retries
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { config } from '../lib/config.mjs';
import { itnSignature } from '../lib/signature.mjs';
import { save } from '../lib/evidence.mjs';

const c = config();
const VALID_HOSTS = ['www.payfast.co.za', 'sandbox.payfast.co.za', 'w1w.payfast.co.za', 'w2w.payfast.co.za'];
let failNext = process.env.FAIL_FIRST === '1';

async function validHostIps() {
  const ips = new Set();
  for (const h of VALID_HOSTS) {
    try { for (const r of await lookup(h, { all: true })) ips.add(r.address); } catch { /* ignore */ }
  }
  return ips;
}

async function serverValidation(rawBody) {
  const r = await fetch(`${c.processHost}/eng/query/validate`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: rawBody,
  });
  return (await r.text()).trim();
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  if (url.pathname.startsWith('/pages/')) {
    const f = `public/${url.pathname.slice(7).replace(/[^\w.-]/g, '')}`;
    if (existsSync(f)) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(readFileSync(f)); }
  }
  if (url.pathname === '/return' || url.pathname === '/cancel') {
    save('return', url.pathname.slice(1), { query: Object.fromEntries(url.searchParams) });
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end(`${url.pathname.slice(1)} received for ${url.searchParams.get('ref')}`);
  }
  if (url.pathname !== '/itn' || req.method !== 'POST') { res.writeHead(404); return res.end(); }

  let raw = '';
  for await (const chunk of req) raw += chunk;
  const fields = Object.fromEntries(new URLSearchParams(raw));
  const sourceIp = (req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim().replace(/^::ffff:/, '');

  const checks = {
    signature: itnSignature(raw, c.passphrase) === fields.signature,
    sourceIpKnown: (await validHostIps()).has(sourceIp),
    serverValidation: await serverValidation(raw).catch((e) => `error: ${e.message}`),
  };
  const answer = failNext ? 500 : 200;
  failNext = false;
  const file = save('itn', fields.payment_status ?? 'unknown', {
    receivedAt: new Date().toISOString(), sourceIp, headers: req.headers, raw, fields, checks, answeredWith: answer,
  });
  console.log(`${new Date().toISOString()} ITN ${fields.payment_status} ${fields.m_payment_id ?? ''} token=${fields.token ?? '-'} → ${answer}`, checks, file);
  res.writeHead(answer);
  res.end();
}).listen(Number(process.env.PORT ?? 8787), () => console.log(`ITN receiver on :${process.env.PORT ?? 8787}`));
