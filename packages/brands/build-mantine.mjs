// Generates the Mantine theme for the web app from a brand file.
// Usage: node packages/brands/build-mantine.mjs [brand]   (default: every brand)
// Output: packages/brands/dist/<brand>.mantine.ts — a plain object (no Mantine import, so this package
// stays dependency-free) that packages/ui passes to createTheme(). Everything Mantine has no slot for
// (semantic colours, registers, component specs) is in dist/<brand>.css; packages/ui's CSS reads it there.
// The back office uses only primaryColor/colors from this, as the brief says (stock Mantine).
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brandIds, brandsDir, header, isMeta, loadBrand } from './tokens.mjs';

// Mantine needs ten shades per colour (index 0 = lightest). The ramps' 50…900 are exactly ten.
const STEPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900'];
// Mantine's spacing scale, mapped onto the brand's 4 px space scale.
const SPACING = { xs: '2', sm: '3', md: '4', lg: '6', xl: '8' };

export const render = (id) => {
  const brand = loadBrand(id);
  const colors = {};
  for (const [family, steps] of Object.entries(brand.palette)) {
    if (isMeta(family)) continue;
    colors[family === 'neutral' ? 'gray' : family] = STEPS.map((s) => {
      if (!steps[s]) throw new Error(`palette.${family}.${s} is missing: Mantine needs ten shades`);
      return steps[s];
    });
  }
  // The back office's primary is "{palette.teal}"; the product's primary fill is teal 600 (index 6).
  const primaryRef = brand.registers.backoffice.primary.match(/^\{palette\.(\w+)\}$/)?.[1];
  if (!primaryRef) throw new Error('registers.backoffice.primary must be a {palette.<family>} reference');
  const primaryFill = brand.modes.light.color.primary.fill.match(/^\{palette\.(\w+)\.(\d+)\}$/);
  if (!primaryFill || primaryFill[1] !== primaryRef) throw new Error('color.primary.fill must be a step of the back-office primary family');

  const px = (n) => `${n}px`;
  const radius = Object.fromEntries(['xs', 'sm', 'md', 'lg', 'xl'].map((k) => [k, px(brand.radius[k])]));
  const spacing = Object.fromEntries(Object.entries(SPACING).map(([k, step]) => [k, px(brand.space[step])]));
  const shadow = brand.modes.light.shadow;
  const font = (role) => `"${brand.font[role].family}", ${brand.font.fallback}`;
  const p = brand.registers.parent.type;

  const theme = {
    primaryColor: primaryRef,
    primaryShade: STEPS.indexOf(primaryFill[2]),
    colors,
    white: brand.palette.neutral['0'],
    black: brand.palette.neutral['900'],
    fontFamily: font('text'),
    headings: {
      fontFamily: font('display'),
      fontWeight: String(p.h1.weight),
      sizes: {
        h1: { fontSize: px(p.h1.size), lineHeight: px(p.h1.lineHeight), fontWeight: String(p.h1.weight) },
        h2: { fontSize: px(p.h2.size), lineHeight: px(p.h2.lineHeight), fontWeight: String(p.h2.weight) },
        h3: { fontSize: px(p.h3.size), lineHeight: px(p.h3.lineHeight), fontWeight: String(p.h3.weight) },
      },
    },
    fontSizes: { xs: px(p.caption.size), sm: px(p.small.size), md: px(p.body.size), lg: px(18), xl: px(20) },
    radius,
    defaultRadius: 'md',
    spacing,
    shadows: { xs: shadow.sm, sm: shadow.sm, md: shadow.md, lg: shadow.lg, xl: shadow.lg },
    focusRing: 'auto',
    cursorType: 'pointer',
  };

  return `// ${header(id, 'build-mantine.mjs')}
// Pass to Mantine's createTheme(); pair with dist/${id}.css for the semantic and component tokens.
export const ${id}MantineTheme = ${JSON.stringify(theme, null, 2)} as const;

export default ${id}MantineTheme;
`;
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids = process.argv[2] ? [process.argv[2]] : brandIds();
  mkdirSync(join(brandsDir, 'dist'), { recursive: true });
  for (const id of ids) {
    writeFileSync(join(brandsDir, 'dist', `${id}.mantine.ts`), render(id));
    console.log(`wrote dist/${id}.mantine.ts`);
  }
}
