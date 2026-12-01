// Checks WCAG contrast of the colour pairs a brand file promises.
// Usage: node packages/brands/check-contrast.mjs [brand]   (default: slaag)
// Exits 1 if any pair falls below its minimum.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const brandId = process.argv[2] || 'slaag';
const brand = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), `${brandId}.json`), 'utf8'));

const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const resolve = (value, mode) => {
  const m = typeof value === 'string' && value.match(/^\{(.+)\}$/);
  if (!m) return value;
  const path = m[1];
  const root = path.startsWith('color.') ? brand.modes[mode] : brand;
  const next = get(root, path);
  if (next === undefined) throw new Error(`Unresolved reference ${value}`);
  return resolve(next, mode);
};

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [foreground, background, minimum, why]
const TEXT = 4.5, UI = 3;
const pairs = [
  ['color.text.default', 'color.background.page', TEXT, 'body text'],
  ['color.text.muted', 'color.background.page', TEXT, 'secondary text'],
  ['color.text.subtle', 'color.background.page', TEXT, 'labels, meta'],
  ['color.text.subtle', 'color.surface.sunken', TEXT, 'labels on sunken surface'],
  ['color.text.link', 'color.background.page', TEXT, 'links'],
  ['color.text.link', 'color.surface.default', TEXT, 'links on cards'],
  ['color.text.accent', 'color.background.page', TEXT, 'orange text'],
  ['color.text.accent', 'color.surface.accentSoft', TEXT, 'orange text on cream'],
  ['color.text.danger', 'color.background.page', TEXT, 'error text'],
  ['color.primary.on', 'color.primary.fill', TEXT, 'primary button label'],
  ['color.primary.on', 'color.primary.fillHover', TEXT, 'primary button hover'],
  ['color.primary.onSoft', 'color.primary.soft', TEXT, 'tinted green chip'],
  ['color.accent.on', 'color.accent.fill', TEXT, 'text on orange'],
  ['color.accent.on', 'color.accent.fillHover', TEXT, 'text on orange hover'],
  ['color.accent.onSoft', 'color.accent.soft', TEXT, 'tinted orange chip'],
  ['color.danger.on', 'color.danger.fill', TEXT, 'destructive button'],
  ['color.danger.onSoft', 'color.danger.soft', TEXT, 'error banner'],
  ['color.feedback.correct.on', 'color.feedback.correct.fill', TEXT, 'correct fill label'],
  ['color.feedback.correct.text', 'color.feedback.correct.surface', TEXT, 'correct message'],
  ['color.feedback.correct.icon', 'color.feedback.correct.surface', UI, 'correct icon'],
  ['color.feedback.partial.on', 'color.feedback.partial.fill', TEXT, 'partial fill label'],
  ['color.feedback.partial.text', 'color.feedback.partial.surface', TEXT, 'partial message'],
  ['color.feedback.partial.icon', 'color.feedback.partial.surface', UI, 'partial icon'],
  ['color.feedback.wrong.on', 'color.feedback.wrong.fill', TEXT, 'wrong fill label'],
  ['color.feedback.wrong.text', 'color.feedback.wrong.surface', TEXT, 'wrong message'],
  ['color.feedback.wrong.icon', 'color.feedback.wrong.surface', UI, 'wrong icon'],
  ['color.readiness.onTrack.text', 'color.readiness.onTrack.surface', TEXT, 'on-track label'],
  ['color.readiness.needsAttention.text', 'color.readiness.needsAttention.surface', TEXT, 'attention label'],
  ['color.readiness.notStarted.text', 'color.readiness.notStarted.surface', TEXT, 'not-started label'],
  ['color.reward.on', 'color.reward.fill', TEXT, 'credit/streak badge'],
  ['color.border.input', 'color.surface.default', UI, 'input boundary'],
  ['color.border.focus', 'color.background.page', UI, 'focus ring'],
  ['color.progress.fill', 'color.progress.track', UI, 'progress bar'],
];

let failed = 0;
for (const mode of Object.keys(brand.modes).filter((m) => brand.modes[m])) {
  console.log(`\n${brandId} · ${mode}`);
  for (const [fg, bg, min, why] of pairs) {
    const a = resolve(`{${fg}}`, mode), b = resolve(`{${bg}}`, mode);
    const r = ratio(a, b);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.toFixed(2).padStart(5)}:1 (min ${min})  ${a} on ${b}  ${why}`);
  }
}
console.log(failed ? `\n${failed} pair(s) below minimum` : '\nAll pairs pass');
process.exit(failed ? 1 : 0);
