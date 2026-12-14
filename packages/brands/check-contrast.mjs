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
const TEXT = 4.5, UI = 3, LARGE = 3; // LARGE: text ≥ 24px, or ≥ 18.66px bold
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
  ['color.primary.onSoft', 'color.primary.soft', TEXT, 'tinted teal chip'],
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
  ['color.text.spark', 'color.background.page', TEXT, 'magenta text'],
  ['color.text.deep', 'color.background.page', TEXT, 'plum text'],
  ['color.text.inverse', 'color.surface.deep', TEXT, 'white on plum section'],
  ['color.signature.on', 'color.signature.fill', TEXT, 'text on lime'],
  ['color.signature.on', 'color.signature.fillHover', TEXT, 'text on lime hover'],
  ['color.signature.onSoft', 'color.signature.soft', TEXT, 'soft lime chip'],
  ['color.spark.on', 'color.spark.fill', TEXT, 'magenta badge'],
  ['color.spark.on', 'color.spark.fillHover', TEXT, 'magenta badge hover'],
  ['color.spark.onSoft', 'color.spark.soft', TEXT, 'soft magenta chip'],
  ['color.reward.credits.on', 'color.reward.credits.fill', TEXT, 'credits badge'],
  ['color.reward.streak.on', 'color.reward.streak.fill', LARGE, 'streak counter (large bold)'],
  ['color.reward.badge.on', 'color.reward.badge.fill', TEXT, 'achievement badge'],
  ['color.border.input', 'color.surface.default', UI, 'input boundary'],
  ['color.border.focus', 'color.background.page', UI, 'focus ring'],
  ['color.progress.fill', 'color.progress.track', UI, 'progress bar'],
  // Accepted from the kitchen sink (2026-12-14): toast, tooltip, credits counter, answer choices.
  ['color.inverse.text', 'color.inverse.surface', TEXT, 'toast and tooltip text'],
  ['color.inverse.action', 'color.inverse.surface', TEXT, 'toast action'],
  ['color.inverse.icon', 'color.inverse.surface', UI, 'toast icon'],
  ['color.text.default', 'color.reward.creditsSurface', TEXT, 'credits counter'],
  ['color.text.muted', 'color.progress.track', TEXT, 'answer choice: not yet'],
  ['color.text.inverse', 'color.text.disabled', LARGE, 'answer choice letter: not yet (18px black)'],
  ['color.text.subtle', 'color.surface.sunken', TEXT, 'answer choice letter: idle'],
  ['color.feedback.correct.text', 'color.feedback.correct.surface', LARGE, 'feedback title: correct'],
  ['color.text.danger', 'color.surface.default', TEXT, 'field error text'],
  // Back office on the design system (2026-12-14): tags, table header, segmented control.
  ['color.text.muted', 'color.surface.sunken', TEXT, 'tag: neutral; table header; segmented control'],
  ['color.signature.onSoft', 'color.signature.soft', TEXT, 'tag: new'],
  ['color.spark.onSoft', 'color.spark.soft', TEXT, 'tag: soon'],
  ['color.primary.onSoft', 'color.primary.soft', TEXT, 'tag: ok; active top-bar link'],
  ['color.text.accent', 'color.surface.accentSoft', TEXT, 'tag: attention'],
  ['color.danger.onSoft', 'color.danger.soft', TEXT, 'tag: problem'],
];

// Campaign headlines are large display text: 3:1 minimum.
const marketingPairs = Object.entries(brand.marketing?.backgrounds ?? {})
  .filter(([k]) => !k.startsWith('$'))
  .map(([name, b]) => [b.headline, b.edge, LARGE, `ad headline on ${name}`]);

let failed = 0;
for (const mode of Object.keys(brand.modes).filter((m) => brand.modes[m])) {
  console.log(`\n${brandId} · ${mode}`);
  for (const [fg, bg, min, why] of [...pairs, ...(mode === 'light' ? marketingPairs : [])]) {
    const ref = (p) => (p.startsWith('{') ? p : `{${p}}`);
    const a = resolve(ref(fg), mode), b = resolve(ref(bg), mode);
    const r = ratio(a, b);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.toFixed(2).padStart(5)}:1 (min ${min})  ${a} on ${b}  ${why}`);
  }
}
console.log(failed ? `\n${failed} pair(s) below minimum` : '\nAll pairs pass');
process.exit(failed ? 1 : 0);
