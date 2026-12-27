// Generates the colours, sizes and names for email from a brand file: mail programs don't support CSS variables.
// Usage: node packages/brands/build-email.mjs [brand]   (default: every brand)
// Output: packages/brands/dist/<brand>.email.ts, read only by packages/notification-templates.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brandIds, brandsDir, header, loadBrand, resolve } from './tokens.mjs';

export const render = (id) => {
  const brand = loadBrand(id);
  const { color } = brand.modes.light;
  const parent = brand.registers.parent;
  const value = (v) => resolve(brand, v);
  const px = (v) => `${value(v)}px`;
  const type = ({ family, size, lineHeight, weight }) => ({
    fontFamily: `"${brand.font[family].family}", ${brand.font.fallback}`,
    fontSize: px(size),
    lineHeight: px(lineHeight),
    fontWeight: weight,
  });
  const tokens = {
    name: brand.brand.name,
    color: {
      page: value(color.background.page),
      surface: value(color.surface.default),
      text: value(color.text.default),
      muted: value(color.text.muted),
      link: value(color.text.link),
      brand: value(color.text.brand),
      border: value(color.border.default),
      primary: value(color.primary.fill),
      onPrimary: value(color.primary.on),
    },
    type: { h1: type(parent.type.h1), h3: type(parent.type.h3), body: type(parent.type.body), small: type(parent.type.small), button: type(parent.type.button) },
    radius: { card: px(parent.radius.card), button: px(parent.radius.button) },
    space: Object.fromEntries(['1', '2', '3', '4', '6', '8'].map((k) => [`s${k}`, px(brand.space[k])])),
    border: px(parent.border.width),
    /** A button's padding makes it at least as tall as the parent register's tap target. */
    buttonPadding: `${Math.ceil((parent.tapTarget - parent.type.button.lineHeight) / 2)}px ${px(brand.space['6'])}`,
    width: '560px',
  };
  return `// ${header(id, 'build-email.mjs')}
export const ${id}EmailTokens = ${JSON.stringify(tokens, null, 2)} as const;

export default ${id}EmailTokens;
`;
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids = process.argv[2] ? [process.argv[2]] : brandIds();
  mkdirSync(join(brandsDir, 'dist'), { recursive: true });
  for (const id of ids) {
    writeFileSync(join(brandsDir, 'dist', `${id}.email.ts`), render(id));
    console.log(`wrote dist/${id}.email.ts`);
  }
}
