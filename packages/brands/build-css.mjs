// Generates CSS custom properties from a brand file, so web pages, packages/ui and design
// mock-ups reference the tokens instead of copying values.
// Usage: node packages/brands/build-css.mjs [brand]   (default: every brand)
// Output: packages/brands/dist/<brand>.css
//   --<brand>-<family>-<step>   palette ramps             e.g. --slaag-teal-600
//   --color-<role>-<name>       semantic colours (light)   e.g. --color-primary-fill
//   --shadow-*, --font-*, --radius-*, --space-*
//   --<register>-*              child / parent registers   e.g. --child-focus-ring-width
//   --<component>-*             accepted component specs   e.g. --button-child-height-lg
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brandIds, brandsDir, header, isColour, isMeta, isUnitless, kebab, loadBrand, walk } from './tokens.mjs';

export const render = (id) => {
  const brand = loadBrand(id);

  // A {palette.x.y} reference becomes var(--<brand>-x-y); {color.a.b} var(--color-a-b); and so on.
  const toCss = (v, key = '') => {
    if (typeof v === 'number') return isUnitless(key) ? String(v) : `${v}px`;
    if (typeof v !== 'string') return String(v);
    return v.replace(/\{([^}]+)\}/g, (_, path) => {
      const [head, ...rest] = path.split('.');
      if (head === 'palette') return `var(--${id}-${rest.map(kebab).join('-')})`;
      if (['color', 'shadow', 'radius', 'space'].includes(head)) return `var(--${head}-${rest.map(kebab).join('-')})`;
      throw new Error(`No CSS form for reference {${path}}`);
    });
  };
  const isCssValue = (v) => typeof v === 'number' || isColour(v) || (typeof v === 'string' && /^\{[^}]+\}$/.test(v));

  const lines = [];
  const flat = (obj, prefix, anyString = false) =>
    walk(obj, (path, v) => {
      // Size maps such as fontWeight: { lg, md } take their unit from the map's own key.
      const last = path[path.length - 1];
      const key = /^(lg|md|sm|child|parent)$/.test(last) && path.length > 1 ? path[path.length - 2] : last;
      const name = `${prefix}-${path.map(kebab).join('-')}`;
      if (last === 'shadow' && typeof v === 'string' && !v.startsWith('{')) lines.push(`  ${name}: var(--shadow-${v});`);
      else if (last === 'family' && typeof v === 'string') lines.push(`  ${name}: var(--font-${v});`);
      else if (isCssValue(v) || (anyString && typeof v === 'string')) lines.push(`  ${name}: ${toCss(v, key)};`);
      // Other strings (names, notes, placements) are not CSS values.
    });

  lines.push('  /* Palette */');
  for (const [family, steps] of Object.entries(brand.palette)) {
    if (isMeta(family)) continue;
    for (const [step, hex] of Object.entries(steps)) if (!isMeta(step)) lines.push(`  --${id}-${family}-${step}: ${hex};`);
  }
  const light = brand.modes.light;
  lines.push('', '  /* Semantic colours (light mode) */');
  flat(light.color, '--color');
  lines.push('', '  /* Shadows */');
  flat(light.shadow, '--shadow', true);
  lines.push('', '  /* Type */');
  const f = brand.font;
  lines.push(`  --font-display: "${f.display.family}", ${f.fallback};`, `  --font-text: "${f.text.family}", ${f.fallback};`);
  lines.push('', '  /* Radius and space (px) */');
  for (const [k, v] of Object.entries(brand.radius)) if (!isMeta(k)) lines.push(`  --radius-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(brand.space)) if (!isMeta(k)) lines.push(`  --space-${k}: ${v}px;`);
  lines.push('', '  /* Registers */');
  for (const reg of ['child', 'parent']) flat(brand.registers[reg], `--${reg}`);
  lines.push('', '  /* Components (accepted from the kitchen sink) */');
  for (const [name, spec] of Object.entries(brand.components ?? {})) if (!isMeta(name)) flat(spec, `--${kebab(name)}`);

  return `/* ${header(id, 'build-css.mjs')} */
/* Light mode only; a dark mode adds a second block when brand.modes.dark is defined. */
:root {
${lines.join('\n')}
}
`;
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids = process.argv[2] ? [process.argv[2]] : brandIds();
  mkdirSync(join(brandsDir, 'dist'), { recursive: true });
  for (const id of ids) {
    const css = render(id);
    writeFileSync(join(brandsDir, 'dist', `${id}.css`), css);
    console.log(`wrote dist/${id}.css (${css.split('\n').filter((l) => l.trim().startsWith('--')).length} variables)`);
  }
}
