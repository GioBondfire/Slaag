// Generates CSS custom properties from a brand file, so web pages and design
// mock-ups reference the tokens instead of copying colour values.
// Usage: node packages/brands/build-css.mjs [brand]   (default: slaag)
// Output: packages/brands/dist/<brand>.css
//   --<brand>-<family>-<step>   palette ramps            e.g. --slaag-teal-600
//   --color-<role>-<name>       semantic colours (light)  e.g. --color-primary-fill
//   --shadow-*, --font-*, --radius-*, --space-*
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const id = process.argv[2] || 'slaag';
const brand = JSON.parse(readFileSync(join(here, `${id}.json`), 'utf8'));
const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const isMeta = (k) => k.startsWith('$');

// A {palette.x.y} reference becomes var(--<brand>-x-y); a {color.a.b} reference var(--color-a-b).
const toCss = (v) => {
  if (typeof v !== 'string') return String(v);
  return v.replace(/\{([^}]+)\}/g, (_, path) => {
    const [head, ...rest] = path.split('.');
    if (head === 'palette') return `var(--${id}-${rest.map(kebab).join('-')})`;
    if (head === 'color') return `var(--color-${rest.map(kebab).join('-')})`;
    if (head === 'shadow') return `var(--shadow-${rest.map(kebab).join('-')})`;
    throw new Error(`No CSS form for reference {${path}}`);
  });
};

const lines = [];
const flat = (obj, prefix) => {
  for (const [k, v] of Object.entries(obj)) {
    if (isMeta(k)) continue;
    const name = `${prefix}-${kebab(k)}`;
    if (v && typeof v === 'object') flat(v, name);
    else lines.push(`  ${name}: ${toCss(v)};`);
  }
};

lines.push('  /* Palette */');
for (const [family, steps] of Object.entries(brand.palette)) {
  if (isMeta(family)) continue;
  for (const [step, hex] of Object.entries(steps)) if (!isMeta(step)) lines.push(`  --${id}-${family}-${step}: ${hex};`);
}
const light = brand.modes.light;
lines.push('', '  /* Semantic colours (light mode) */');
flat(light.color, '--color');
lines.push('', '  /* Shadows */');
flat(light.shadow, '--shadow');
lines.push('', '  /* Type */');
const f = brand.font;
lines.push(`  --font-display: "${f.display.family}", ${f.fallback};`, `  --font-text: "${f.text.family}", ${f.fallback};`);
lines.push('', '  /* Radius and space (px) */');
for (const [k, v] of Object.entries(brand.radius)) lines.push(`  --radius-${k}: ${v}px;`);
for (const [k, v] of Object.entries(brand.space)) if (!isMeta(k)) lines.push(`  --space-${k}: ${v}px;`);

const css = `/* Generated from packages/brands/${id}.json by build-css.mjs — do not edit by hand. */
/* Light mode only; a dark mode adds a second block when brand.modes.dark is defined. */
:root {
${lines.join('\n')}
}
`;
mkdirSync(join(here, 'dist'), { recursive: true });
writeFileSync(join(here, 'dist', `${id}.css`), css);
console.log(`wrote dist/${id}.css (${lines.filter((l) => l.includes('--')).length} variables)`);
