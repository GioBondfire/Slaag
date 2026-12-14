// Generates Slaag app-icon files from the agency mark (assets/slaag/mark-*.svg).
// Usage: node packages/brands/make-app-icon.mjs   → assets/slaag/app-icon/*
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

const here = dirname(fileURLToPath(import.meta.url));
const A = join(here, 'assets/slaag');
const OUT = join(A, 'app-icon');
mkdirSync(OUT, { recursive: true });

// Mark paths (dot, tip, tick) from the agency logo; mark box is 58.4 × 37.2.
const markSrc = readFileSync(join(A, 'mark-dark.svg'), 'utf8');
const [dot, tip, tick] = [...markSrc.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
const MW = 58.4, MH = 37.2;

// Place the mark in a 1024 box: width = share of the box, optically nudged down a touch.
const markGroup = ({ ink, accent }, share, box = 1024) => {
  const s = (box * share) / MW;
  const x = (box - MW * s) / 2, y = (box - MH * s) / 2 + box * 0.015;
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(4)})">
    <path fill="${accent}" d="${dot}"/><path fill="${accent}" d="${tip}"/><path fill="${ink}" fill-rule="evenodd" d="${tick}"/></g>`;
};
const svg = (inner, title = 'Slaag') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" role="img" aria-label="${title}"><title>${title}</title>${inner}</svg>\n`;

const TEAL = '#52A7A9', LIME = '#CED534', NAVY = '#123356', WHITE = '#FFFFFF';
const variants = {
  lime: { bg: LIME, mark: { ink: NAVY, accent: TEAL } },    // primary: navy tick on lime is 7:1, stands out on any wallpaper
  teal: { bg: TEAL, mark: { ink: WHITE, accent: LIME } },   // alternative: calmer, but white on teal is only 2.8:1
};

const files = {};
for (const [name, v] of Object.entries(variants)) {
  const suffix = name === 'lime' ? '' : `-${name}`;
  // Full-bleed square: iOS / App Store / Play Store / web (the OS rounds the corners).
  files[`app-icon${suffix}.svg`] = svg(`<rect width="1024" height="1024" fill="${v.bg}"/>${markGroup(v.mark, 0.62)}`);
  // Android adaptive icon: foreground layer (108dp canvas, mark inside the 66dp safe circle) + background colour.
  files[`android-foreground${suffix}.svg`] = svg(markGroup(v.mark, 0.5));
  files[`android-background${suffix}.svg`] = svg(`<rect width="1024" height="1024" fill="${v.bg}"/>`);
  // Web manifest "maskable": mark inside the central 80% safe zone.
  files[`maskable${suffix}.svg`] = svg(`<rect width="1024" height="1024" fill="${v.bg}"/>${markGroup(v.mark, 0.54)}`);
}
// Android 13+ themed (monochrome) icon: one colour, the system tints it.
files['android-monochrome.svg'] = svg(markGroup({ ink: '#000000', accent: '#000000' }, 0.5));
// Favicon: rounded lime tile, mark larger so it survives 16–32px.
files['favicon.svg'] = svg(`<rect width="1024" height="1024" rx="224" fill="${LIME}"/>${markGroup(variants.lime.mark, 0.8)}`);
for (const [n, c] of Object.entries(files)) writeFileSync(join(OUT, n), c);

// PNG exports.
const pngs = [
  ['app-icon.svg', 1024, 'app-icon-1024.png'], ['app-icon.svg', 512, 'play-store-512.png'],
  ['app-icon.svg', 180, 'apple-touch-icon-180.png'], ['app-icon.svg', 192, 'icon-192.png'],
  ['maskable.svg', 512, 'maskable-512.png'], ['android-foreground.svg', 432, 'android-foreground-432.png'],
  ['android-monochrome.svg', 432, 'android-monochrome-432.png'],
  ['favicon.svg', 32, 'favicon-32.png'], ['favicon.svg', 16, 'favicon-16.png'],
  ['app-icon-teal.svg', 1024, 'app-icon-teal-1024.png'],
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [src, size, out] of pngs) {
  await page.setViewportSize({ width: size, height: size });
  const b64 = Buffer.from(files[src]).toString('base64');
  await page.setContent(`<body style="margin:0;background:transparent"><img width="${size}" height="${size}" src="data:image/svg+xml;base64,${b64}"></body>`);
  await page.screenshot({ path: join(OUT, out), omitBackground: true });
}
await browser.close();
console.log(Object.keys(files).length, 'svg +', pngs.length, 'png in', OUT);
