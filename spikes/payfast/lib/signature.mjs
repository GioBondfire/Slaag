// PayFast signatures, as described in PayFast's developer docs (to be verified by the spike, Q12).
import { createHash } from 'node:crypto';

// PHP urlencode style: spaces as '+', uppercase percent-encoding.
export function pfEncode(value) {
  return encodeURIComponent(String(value).trim())
    .replace(/%20/g, '+')
    .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

const md5 = (s) => createHash('md5').update(s).digest('hex');

// Checkout forms and onsite requests: fields in the documented order, empty values left out.
export function formSignature(orderedFields, passphrase) {
  const parts = orderedFields
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
    .map(([k, v]) => `${k}=${pfEncode(v)}`);
  if (passphrase) parts.push(`passphrase=${pfEncode(passphrase)}`);
  return md5(parts.join('&'));
}

// ITN: every posted field in the order received, except 'signature'.
export function itnSignature(rawBody, passphrase) {
  const pairs = rawBody.split('&').filter((p) => p && !p.startsWith('signature='));
  let s = pairs.join('&');
  if (passphrase) s += `&passphrase=${pfEncode(passphrase)}`;
  return md5(s);
}

// Subscriptions API: headers + body fields + passphrase, sorted by key.
export function apiSignature(fields, passphrase) {
  const all = { ...fields, passphrase };
  const s = Object.keys(all)
    .sort()
    .filter((k) => all[k] !== undefined && all[k] !== '')
    .map((k) => `${k}=${pfEncode(all[k])}`)
    .join('&');
  return md5(s);
}
