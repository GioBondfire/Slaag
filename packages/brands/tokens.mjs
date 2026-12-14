// Shared reader for brand files, used by the generators (build-css, build-mantine, build-compose)
// and their up-to-date test. Brand-neutral: it knows the file's structure, never its values.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const brandsDir = dirname(fileURLToPath(import.meta.url));
export const repoRoot = join(brandsDir, '..', '..');

export const isMeta = (k) => k.startsWith('$');
export const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/** Ids of every brand file in packages/brands (slaag.json → "slaag"). */
export const brandIds = () =>
  readdirSync(brandsDir)
    .filter((f) => f.endsWith('.json') && f !== 'package.json')
    .map((f) => f.slice(0, -'.json'.length))
    .sort();

export const loadBrand = (id) => JSON.parse(readFileSync(join(brandsDir, `${id}.json`), 'utf8'));

const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);

/**
 * Resolves a "{path}" reference to its final value. {color.*} and {shadow.*} resolve inside the mode;
 * everything else ({palette.*}, {radius.*}, {space.*}) from the brand root. Non-references pass through.
 */
export const resolve = (brand, value, mode = 'light') => {
  const m = typeof value === 'string' && value.match(/^\{(.+)\}$/);
  if (!m) return value;
  const path = m[1];
  const root = path.startsWith('color.') || path.startsWith('shadow.') ? brand.modes[mode] : brand;
  const next = get(root, path);
  if (next === undefined) throw new Error(`Unresolved reference ${value}`);
  return resolve(brand, next, mode);
};

/** True for values that are colours (hex, rgb/rgba, transparent). */
export const isColour = (v) => typeof v === 'string' && (/^#[0-9a-f]{6}$/i.test(v) || /^rgba?\(/.test(v) || v === 'transparent');

/** Keys whose numbers carry no unit; every other number in components is a length in px. */
const UNITLESS = /(weight|opacity|ms|maxitems)$/i;
export const isUnitless = (key) => UNITLESS.test(key);
/** Keys whose lengths are type sizes (sp on Android, px on the web). */
export const isTypeSize = (key) => /(fontsize|titlesize|bodysize)$/i.test(key);

/** Depth-first walk over a token tree, skipping $meta keys: visit(pathArray, value). */
export const walk = (obj, visit, path = []) => {
  for (const [k, v] of Object.entries(obj)) {
    if (isMeta(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, visit, [...path, k]);
    else visit([...path, k], v);
  }
};

export const header = (id, script) => `Generated from packages/brands/${id}.json by packages/brands/${script} — do not edit by hand.`;
