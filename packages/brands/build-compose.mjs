// Generates the Jetpack Compose tokens for each Android brand flavor from its brand file.
// Usage: node packages/brands/build-compose.mjs [brand]   (default: every brand)
// Output: android/designsystem/src/<brand>/kotlin/za/co/slaag/designsystem/brand/BrandTokens.kt
// Every flavor's file declares the same `object BrandTokens`, so brand-neutral code in src/main
// (SlaagTheme and the components) compiles against whichever flavor is being built.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brandIds, header, isMeta, isTypeSize, isUnitless, loadBrand, repoRoot, resolve, walk } from './tokens.mjs';

export const PACKAGE = 'za.co.slaag.designsystem.brand';
export const outputPath = (id) =>
  join(repoRoot, 'android', 'designsystem', 'src', id, 'kotlin', ...PACKAGE.split('.'), 'BrandTokens.kt');

const pascal = (s) => {
  if (s === '2xl') return 'Xxl';
  const p = s.replace(/(^|[-_ ])(\w)/g, (_, __, c) => c.toUpperCase());
  const q = p.charAt(0).toUpperCase() + p.slice(1);
  return /^\d/.test(q) ? `S${q}` : q;
};
const camel = (s) => {
  const p = pascal(s);
  return /^S\d/.test(p) ? p : p.charAt(0).toLowerCase() + p.slice(1);
};

const kotlinColour = (v) => {
  if (v === 'transparent') return 'Color.Transparent';
  const hex = v.match(/^#([0-9a-f]{6})$/i);
  if (hex) return `Color(0xFF${hex[1].toUpperCase()})`;
  const rgba = v.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
  if (rgba) return `Color(red = ${rgba[1]}, green = ${rgba[2]}, blue = ${rgba[3]}, alpha = ${Math.round(Number(rgba[4] ?? 1) * 255)})`;
  throw new Error(`Not a colour: ${v}`);
};

export const render = (id) => {
  const brand = loadBrand(id);
  const out = [];
  const indent = (d) => '    '.repeat(d);

  // Writes a token tree as nested objects. leaf(key, resolvedValue) returns a Kotlin expression or null to skip.
  const tree = (name, obj, depth, leaf, parentKey = '') => {
    out.push(`${indent(depth)}object ${pascal(name)} {`);
    for (const [k, v] of Object.entries(obj)) {
      if (isMeta(k)) continue;
      if (v && typeof v === 'object' && !Array.isArray(v)) tree(k, v, depth + 1, leaf, k);
      else {
        // Size maps such as fontSize: { lg, md } take their unit from the map's own key.
        const expr = leaf(/^(lg|md|sm|child|parent)$/.test(k) ? parentKey : k, v);
        if (expr !== null) out.push(`${indent(depth + 1)}val ${camel(k)} = ${expr}`);
      }
    }
    out.push(`${indent(depth)}}`);
  };

  // Bare size and lineHeight are type sizes (sp) only inside a register's type scale.
  const anyValue = (key, raw, typeScale = false) => {
    const v = resolve(brand, raw);
    if (typeof v === 'number') {
      if (/weight$/i.test(key)) return `androidx.compose.ui.text.font.FontWeight(${v})`;
      if (/opacity$/i.test(key)) return `${v}f`;
      if (isUnitless(key)) return String(v);
      if (isTypeSize(key) || (typeScale && /^(size|lineHeight)$/.test(key))) return `${v}.sp`;
      return `${v}.dp`;
    }
    if (typeof v === 'string') {
      if (/^#|^rgba?\(|^transparent$/.test(v)) return kotlinColour(v);
      if (key === 'family') return `FontRole.${pascal(v)}`;
      return JSON.stringify(v);
    }
    return null;
  };

  out.push(`// ${header(id, 'build-compose.mjs')}`, `package ${PACKAGE}`, '');
  out.push('import androidx.compose.ui.graphics.Color',
    'import androidx.compose.ui.unit.dp', 'import androidx.compose.ui.unit.sp', '');
  out.push('/** Which of the brand\'s two typefaces a text style uses; SlaagTheme maps each to a FontFamily. */');
  out.push('enum class FontRole { Display, Text }', '');
  out.push(`/** Tokens of the "${brand.brand.name}" brand (flavor \`${id}\`). Read these through SlaagTheme; never copy the values. */`);
  out.push('object BrandTokens {');
  out.push(`    const val BRAND_ID = ${JSON.stringify(id)}`);
  out.push(`    const val DISPLAY_FONT = ${JSON.stringify(brand.font.display.family)}`);
  out.push(`    const val TEXT_FONT = ${JSON.stringify(brand.font.text.family)}`, '');

  // Palette: one val per step, e.g. Palette.teal600.
  out.push('    object Palette {');
  for (const [family, steps] of Object.entries(brand.palette)) {
    if (isMeta(family)) continue;
    for (const [step, hex] of Object.entries(steps)) if (!isMeta(step)) out.push(`        val ${family}${step} = ${kotlinColour(hex)}`);
  }
  out.push('    }', '');

  // Semantic colours, resolved for light mode; non-colour strings (credit names, icon notes) are left out.
  const colours = brand.modes.light.color;
  tree('Colors', colours, 1, (k, raw) => {
    const v = resolve(brand, raw);
    return typeof v === 'string' && /^#|^rgba?\(/.test(v) ? kotlinColour(v) : null;
  });
  out.push('');
  tree('Radius', Object.fromEntries(Object.entries(brand.radius).filter(([k]) => !isMeta(k)).map(([k, v]) => [k, v])), 1, (k, v) => `${v}.dp`);
  out.push('');
  tree('Space', brand.space, 1, (k, v) => `${v}.dp`);
  out.push('');
  const registers = { child: brand.registers.child, parent: brand.registers.parent };
  tree('Registers', registers, 1, (k, v) => anyValue(k, v, true));
  out.push('');
  tree('Components', brand.components, 1, anyValue);
  out.push('}', '');

  // Sanity: every val name must be a valid Kotlin identifier.
  for (const line of out) {
    const m = line.match(/^\s*val (\S+) =/);
    if (m && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(m[1])) throw new Error(`Bad Kotlin name: ${m[1]}`);
  }
  return out.join('\n');
};

// Also used by the up-to-date test.
export const walkTokens = walk;

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids = process.argv[2] ? [process.argv[2]] : brandIds();
  for (const id of ids) {
    const file = outputPath(id);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, render(id));
    console.log(`wrote ${file.slice(repoRoot.length + 1)}`);
  }
}
