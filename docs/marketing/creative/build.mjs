// Builds Slaag ad images (1:1 and 9:16) from the ad definitions in ./ads.mjs,
// in the 2026-12-01 agency look, with colours from packages/brands/slaag.json.
// Usage: node docs/marketing/creative/build.mjs <set-folder>   e.g. term1-set1
// Output in <set-folder>/: <ad-id>-1x1.png, <ad-id>-9x16.png,
//   src/<ad-id>-<fmt>.html (plain page) and canvas/Ad-<ad-id>-<fmt>.dc.html (design-canvas artboard).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sets } from './ads.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const setName = process.argv[2] || 'term1-set1';
const ads = sets[setName];
if (!ads) { console.error(`Unknown set ${setName}`); process.exit(1); }

// ---- Brand tokens -----------------------------------------------------------
const brand = JSON.parse(readFileSync(join(here, '../../../packages/brands/slaag.json'), 'utf8'));
const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const resolve = (v) => {
  const m = typeof v === 'string' && v.match(/^\{(.+)\}$/);
  if (!m) return v;
  const root = /^(color|shadow)\./.test(m[1]) ? brand.modes.light : brand;
  return resolve(get(root, m[1]));
};
const P = brand.palette;
const C = (path) => resolve(`{color.${path}}`);
const T = {
  ink: P.neutral['900'], muted: P.neutral['700'], subtle: P.neutral['600'], line: P.neutral['200'],
  paper: P.neutral['25'], white: P.neutral['0'], lime: P.lime['300'],
  teal: C('primary.fill'), tealDark: C('primary.onSoft'), tealSoft: C('primary.soft'),
  orange: C('accent.fill'), orangeSoft: C('accent.soft'), orangeText: C('accent.onSoft'),
};
const BG = Object.fromEntries(Object.entries(brand.marketing.backgrounds)
  .filter(([k]) => !k.startsWith('$'))
  .map(([k, b]) => [k, { edge: resolve(b.edge), glow: resolve(b.glow), headline: resolve(b.headline), dot: resolve(b.logoDot) }]));

const CANVAS_ASSETS = JSON.parse(readFileSync(join(here, 'photos', 'canvas-assets.json'), 'utf8'));
const DESCRIPTOR = brand.brand.descriptor; // locked up with the logo on every ad (decision 2026-11-25)
const CTA = 'Kyk hoe Slaag werk →';
const FONTS = 'https://fonts.googleapis.com/css2?family=Lexend:wght@300;400;600&family=Nunito:wght@400;600;700;800;900&display=swap';

// ---- Pieces -----------------------------------------------------------------
// Agency logo kit (packages/brands/assets/slaag): light on colour, onLime on lime backgrounds.
const ASSETS = join(here, '../../../packages/brands/assets/slaag');
const svgFile = (name, width) => readFileSync(join(ASSETS, name), 'utf8').trim()
  .replace('<svg ', `<svg width="${width}" `).replace(/<title>.*?<\/title>/, '').replace(/\/>/g, '></path>');
const TICK_D = readFileSync(join(ASSETS, 'mark-light.svg'), 'utf8').match(/fill="#FFFFFF" fill-rule="evenodd" d="([^"]+)"/)[1];

const logo = (s, bg) => {
  const onLime = bg.edge === P.lime['300'];
  return `<div style="display:flex;flex-direction:column;align-items:flex-end;gap:${s * 0.16}px;color:${bg.headline}">
  ${svgFile(onLime ? 'logo-on-lime.svg' : 'logo-light.svg', s * 4.2)}
  <span style="font-family:Lexend,sans-serif;font-size:${s * 0.36}px;font-weight:400;white-space:nowrap">${DESCRIPTOR}</span>
</div>`;
};

const tick = (c, s = 28, w = 3) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>`;

const card = (inner, extra = '') => `<div style="background:${T.white};border-radius:28px;padding:34px;box-shadow:0 24px 60px rgba(18,51,86,.28);font-family:Nunito,sans-serif;color:${T.ink};${extra}">${inner}</div>`;
const pill = (txt, bg, fg, size = 26) => `<span style="display:inline-flex;align-items:center;gap:8px;padding:8px 20px;border-radius:999px;background:${bg};color:${fg};font-weight:800;font-size:${size}px;white-space:nowrap">${txt}</span>`;

// The app's question screen in a tilted phone (no mascot: decision 14).
const phone = (w) => {
  const s = w / 440; // design at 440px wide
  const ans = ['Verdamping', 'Fotosintese', 'Bestuiwing', 'Asemhaling'];
  return `<div style="width:${w}px;height:${w * 2.08}px;background:#15171A;border-radius:${64 * s}px;padding:${13 * s}px;box-shadow:${-30 * s}px ${40 * s}px ${80 * s}px rgba(18,51,86,.35);position:relative">
  <div style="width:100%;height:100%;background:${T.paper};border-radius:${52 * s}px;overflow:hidden;padding:${70 * s}px ${30 * s}px 0;font-family:Nunito,sans-serif;color:${T.ink};position:relative">
    <div style="position:absolute;top:${16 * s}px;left:50%;margin-left:${-62 * s}px;width:${124 * s}px;height:${34 * s}px;border-radius:${20 * s}px;background:#15171A"></div>
    <div style="display:flex;align-items:center;gap:${16 * s}px">
      <svg width="${22 * s}" height="${22 * s}" viewBox="0 0 24 24" fill="none" stroke="${T.subtle}" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>
      <div style="flex:1;height:${14 * s}px;border-radius:99px;background:${P.neutral['100']}"><div style="width:45%;height:100%;border-radius:99px;background:${T.teal}"></div></div>
    </div>
    <div style="margin-top:${26 * s}px">${pill('Natuurwetenskappe · Vrydag se toets', T.tealSoft, T.tealDark, 15 * s)}</div>
    <div style="margin-top:${22 * s}px;font-size:${31 * s}px;line-height:1.25;font-weight:800">Wat noem ons die proses waardeur plante hul eie kos maak?</div>
    <div style="display:flex;flex-direction:column;gap:${16 * s}px;margin-top:${30 * s}px">
      ${ans.map((a, i) => `<div style="display:flex;align-items:center;gap:${16 * s}px;padding:${18 * s}px ${22 * s}px;border-radius:999px;background:${T.white};border:${2 * s}px solid ${T.line};box-shadow:0 ${4 * s}px 0 ${T.line};font-size:${23 * s}px;font-weight:700">
        <span style="width:${38 * s}px;height:${38 * s}px;border-radius:99px;background:${P.neutral['100']};display:flex;align-items:center;justify-content:center;font-size:${18 * s}px;font-weight:800;color:${T.muted}">${'ABCD'[i]}</span>${a}</div>`).join('')}
    </div>
    <div style="position:absolute;left:0;right:0;bottom:${34 * s}px;text-align:center;font-size:${18 * s}px;color:${T.subtle};font-weight:600">Tik op jou antwoord. Geen haas nie.</div>
  </div></div>`;
};

// One product card per ad idea (fictional child "Anja"; no real child).
const mocks = {
  testCard: () => card(`
    <div style="font-size:24px;color:${T.subtle};font-weight:700">Kwartaal 1 · Anja</div>
    <div style="font-size:34px;font-weight:900;margin-top:4px;line-height:1.15">Natuurwetenskappe-toets</div>
    <div style="font-size:24px;color:${T.muted};margin-top:6px">Vrydag 12 Feb · bl. 56–71</div>
    <div style="margin-top:20px">${pill(tick(T.tealDark, 22) + 'Op koers', T.tealSoft, T.tealDark)}</div>`),
  notification: () => card(`
    <div style="display:flex;align-items:center;gap:12px;color:${T.subtle};font-size:22px;font-weight:700">
      <span style="width:38px;height:38px;border-radius:10px;background:${T.teal};display:flex;align-items:center;justify-content:center">${tick(T.white, 24, 3.5)}</span>Slaag · nou</div>
    <div style="font-size:31px;font-weight:900;margin-top:14px;line-height:1.2">Anja se sessie is klaar</div>
    <div style="font-size:24px;color:${T.muted};margin-top:10px;line-height:1.4">8 uit 10 reg · Oefen nog: <b style="color:${T.ink}">bestuiwing</b><br>Volgende sessie: Donderdag 16:00</div>`),
  readiness: () => `
    <div style="align-self:flex-start;background:${T.orange};color:${T.ink};font-family:Nunito,sans-serif;font-size:32px;font-weight:900;padding:18px 30px;border-radius:30px 30px 30px 8px;margin-bottom:20px;box-shadow:0 16px 40px rgba(18,51,86,.22)">“Ek het geleer, Ma!”</div>
    ${card(`
      <div style="font-size:22px;color:${T.subtle};font-weight:700">Wat jy op jou foon sien</div>
      <div style="font-size:30px;font-weight:900;margin-top:4px">Natuurwetenskappe-toets</div>
      <div style="display:flex;align-items:baseline;gap:14px;margin-top:14px">
        <div style="font-family:Lexend,sans-serif;font-size:76px;font-weight:600;color:${T.tealDark};line-height:1">72%</div>
        <div style="font-size:22px;color:${T.muted}">gereed</div>
      </div>
      <div style="height:14px;border-radius:999px;background:${P.neutral['100']};margin-top:14px"><div style="width:72%;height:100%;border-radius:999px;background:${T.teal}"></div></div>
      <div style="font-size:22px;color:${T.muted};margin-top:14px">Oefen nog: <b style="color:${T.ink}">bestuiwing</b></div>`)}`,
  feedback: () => card(`
    <div style="font-size:22px;color:${T.subtle};font-weight:700">Vraag 6 · Wat is bestuiwing?</div>
    <div style="margin-top:12px;padding:16px 20px;border-radius:18px;border:2px solid ${T.line};background:${T.paper};font-size:24px;color:${T.muted}">“Wanneer stuifmeel na ’n blom toe gaan.”</div>
    <div style="margin-top:16px;border-radius:20px;background:${T.orangeSoft};padding:18px 22px">
      ${pill('Amper daar!', T.orange, T.ink, 24)}
      <div style="font-size:23px;margin-top:12px;line-height:1.4"><b>Reg:</b> stuifmeel word oorgedra.<br><b>Wat kort:</b> van helmknop na stempel.</div>
    </div>`),
};

// White hand-drawn doodles (chalk ticks, arrows, loops).
const doodles = (items) => items.map(([kind, x, y, s, r]) => {
  const paths = {
    tick: 'M4 26 C9 30 13 36 16 42 C24 26 34 14 48 4',
    arrow: 'M4 40 C16 20 32 12 50 10 M40 4 L51 10 L43 19',
    loop: 'M2 30 C14 32 30 26 30 14 C30 4 18 4 16 14 C14 26 32 36 54 30',
    spark: 'M10 6 L16 18 M28 2 L28 16 M44 8 L38 20',
  };
  return `<svg width="${56 * s}" height="${46 * s}" viewBox="0 0 56 46" fill="none" stroke="#FFFFFF" stroke-width="${3.4 / Math.sqrt(s)}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="position:absolute;left:${x}px;top:${y}px;transform:rotate(${r}deg);opacity:.92"><path d="${paths[kind]}"></path></svg>`;
}).join('');

// One thick white swoosh (a squiggly tick) that ends like the logo's tick: the white stroke
// tapers to a flat cut, a small gap, then a coloured sliver tapering to a sharp point.
// d.path ends at the start of the taper; d.dir is the direction of the final arm.
const ribbon = (W, H, tip, d) => {
  const [ex, ey] = d.path.trim().split(/[\s,]+/).slice(-2).map(Number);
  const len = Math.hypot(...d.dir), ux = d.dir[0] / len, uy = d.dir[1] / len, nx = -uy, ny = ux;
  const pt = (x, y, along, side) => `${(x + ux * along + nx * side).toFixed(1)} ${(y + uy * along + ny * side).toFixed(1)}`;
  const w = d.width / 2, cut = w * 0.5;
  const taper = `M${pt(ex, ey, -3, w)} L${pt(ex, ey, d.taper, cut)} L${pt(ex, ey, d.taper, -cut)} L${pt(ex, ey, -3, -w)} Z`; // 3px overlap hides the seam
  const s0 = d.taper + d.gap;
  const sliver = `M${pt(ex, ey, s0, cut)} Q${pt(ex, ey, s0 + d.sliver * 0.55, cut * 0.55)} ${pt(ex, ey, s0 + d.sliver, -cut * 0.9)} Q${pt(ex, ey, s0 + d.sliver * 0.5, -cut * 0.75)} ${pt(ex, ey, s0, -cut)} Z`;
  const shapes = `<path d="${d.path}" stroke="#FFFFFF" stroke-width="${d.width}" stroke-linecap="butt" stroke-linejoin="round"></path>
  <path d="${taper}" fill="#FFFFFF"></path>
  <path d="${sliver}" fill="${tip}"></path>`;
  return { back: svgLayer(W, H, shapes), front: d.front ? svgLayer(W, H, `<g clip-path="inset(${d.front.map((v) => v + 'px').join(' ')})">${shapes}</g>`) : '' };
};
const svgLayer = (W, H, inner) => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" aria-hidden="true" style="position:absolute;left:0;top:0">${inner}</svg>`;

// Licensed stock cut-out (docs/marketing/creative/photos), centred on cx, standing on the bottom edge.
const PHOTOS = join(here, 'photos');
const photoSrc = (name, forCanvas) => forCanvas ? CANVAS_ASSETS[name] : `data:image/png;base64,${readFileSync(join(PHOTOS, `${name}.png`)).toString('base64')}`;
const photoSize = (name) => { const b = readFileSync(join(PHOTOS, `${name}.png`)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const photo = (ad, L, forCanvas) => {
  const p = { ...L.photo, ...(ad.photo[L.key] || {}) };
  const [w0, h0] = photoSize(ad.photo.file);
  let h = p.h, w = (w0 / h0) * h;
  if (w > p.maxW) { w = p.maxW; h = (h0 / w0) * w; }
  return `<img src="${photoSrc(ad.photo.file, forCanvas)}" alt="" style="position:absolute;left:${Math.round(p.cx - w / 2)}px;top:${Math.round(L.H - h + (p.drop ?? 0))}px;width:${Math.round(w)}px;height:${Math.round(h)}px;filter:drop-shadow(0 20px 30px rgba(18,51,86,.25))">`;
};
const quote = (ad, bg, q) => `<div style="position:absolute;left:${q.left}px;top:${q.top}px;width:${q.w}px;padding:${q.pad}px 0;border-radius:14px;background:rgba(255,255,255,${bg.headline === T.ink ? 0.55 : 0.28});color:${bg.headline};font-family:Lexend,sans-serif;font-weight:600;font-size:${q.size}px;text-align:center;backdrop-filter:blur(2px)">${ad.quote}</div>`;

const badge = (ad, bg, s) => {
  const onLime = bg.edge === T.lime;
  const fill = onLime ? T.ink : T.lime, fg = onLime ? T.white : T.ink;
  return `<div style="position:relative;background:${fill};color:${fg};border-radius:${16 * s}px;padding:${24 * s}px ${30 * s}px ${24 * s}px ${110 * s}px;font-family:Nunito,sans-serif;box-shadow:0 18px 40px rgba(18,51,86,.22)">
    <svg width="${124 * s}" height="${100 * s}" viewBox="-1 1 47 37" aria-hidden="true" style="position:absolute;left:${-30 * s}px;top:${-40 * s}px;overflow:visible;filter:drop-shadow(0 ${5 * s}px ${6 * s}px rgba(18,51,86,.38))"><path d="${TICK_D}" fill="#FFFFFF"></path></svg>
    <div style="font-family:Lexend,sans-serif;font-size:${30 * s}px;font-weight:600;line-height:1.2">${ad.badge}</div>
    <div style="font-family:Lexend,sans-serif;font-size:${26 * s}px;font-weight:300;margin-top:${4 * s}px">${CTA}</div>
  </div>`;
};

// ---- Layouts ----------------------------------------------------------------
const LAYOUT = {
  '1x1': {
    key: '1x1',
    W: 1080, H: 1080, logo: { right: 56, top: 52, s: 54 }, head: { left: 72, top: 158, size: 74, maxW: 940 },
    phone: { left: -40, top: 392, w: 370, rot: -9 }, mock: { left: 470, top: 410, w: 540, rot: 2 },
    badge: { left: 262, bottom: 52, maxW: 640, s: 1 }, glow: '70% 62%',
    ribbon: { width: 44, path: 'M610 960 C610 880 520 870 515 810 C510 750 585 735 610 775 C628 805 645 832 662 852 C730 815 790 788 846 766', dir: [56, -22], taper: 120, gap: 12, sliver: 92 },
    photo: { cx: 760, h: 790, maxW: 640 }, quote: { left: 470, top: 330, w: 520, pad: 18, size: 34 },
    photoRibbon: { width: 44, path: 'M360 720 C520 700 760 655 880 690 C960 715 950 800 870 812 C800 822 700 792 640 780 C668 800 690 820 705 842 C780 770 850 690 905 640', dir: [55, -50], taper: 96, gap: 12, sliver: 78, front: [742, 172, 222, 600] },
    doodles: [['tick', 940, 320, 1.2, 8], ['arrow', 860, 770, 1.1, 14], ['spark', 420, 330, 1, -10], ['loop', 380, 880, 1, 20]],
  },
  '9x16': {
    key: '9x16',
    W: 1080, H: 1920, logo: { right: 64, top: 250, s: 64 }, head: { left: 72, top: 400, size: 84, maxW: 950, oneFlow: true },
    phone: { left: -50, top: 760, w: 500, rot: -9 }, mock: { left: 430, top: 860, w: 590, rot: 2 },
    badge: { right: 56, bottom: 360, maxW: 720, s: 1.15 }, glow: '68% 55%',
    ribbon: { width: 52, path: 'M300 900 C360 760 440 640 520 640 C570 640 600 690 630 730 L660 768 C730 724 790 690 846 662', dir: [56, -28], taper: 124, gap: 14, sliver: 96 },
    photo: { cx: 740, h: 960, maxW: 760, drop: -330 }, quote: { left: 420, top: 600, w: 600, pad: 22, size: 40 },
    photoRibbon: { width: 52, path: 'M300 1080 C480 1060 760 1010 900 1050 C990 1080 980 1180 890 1195 C800 1210 690 1172 630 1160 C665 1185 690 1210 705 1235 C790 1150 860 1060 915 1005', dir: [55, -55], taper: 104, gap: 14, sliver: 84, front: [1122, 150, 680, 590] },
    doodles: [['tick', 900, 640, 1.4, 8], ['arrow', 740, 1290, 1.3, 14], ['spark', 470, 700, 1.1, -10], ['loop', 120, 640, 1.2, -20]],
  },
};

function inner(ad, fmt, forCanvas = false) {
  const L = LAYOUT[fmt], bg = BG[ad.bg];
  const rib = ribbon(L.W, L.H, bg.dot, ad.photo ? L.photoRibbon : L.ribbon);
  return `<div style="box-sizing:border-box;width:${L.W}px;height:${L.H}px;position:relative;overflow:hidden;background:radial-gradient(circle at ${L.glow}, ${bg.glow} 0%, ${bg.edge} 58%);font-family:Nunito,system-ui,sans-serif">
  ${rib.back}
  ${doodles(L.doodles)}
  ${ad.photo ? photo(ad, L, forCanvas) + rib.front : ''}
  <div style="position:absolute;right:${L.logo.right}px;top:${L.logo.top}px">${logo(L.logo.s, bg)}</div>
  <div style="position:absolute;left:${L.head.left}px;top:${L.head.top}px;max-width:${L.head.maxW}px;font-family:Lexend,sans-serif;font-weight:600;font-size:${L.head.size}px;line-height:1.08;letter-spacing:-0.02em;color:${bg.headline}">${L.head.oneFlow && !ad.keepBreaks ? ad.imageHeadline.replaceAll('<br>', ' ') : ad.imageHeadline}</div>
  <div style="position:absolute;left:${L.phone.left}px;top:${L.phone.top}px;transform:rotate(${L.phone.rot}deg);transform-origin:top left">${phone(L.phone.w)}</div>
  ${ad.photo ? (ad.quote ? quote(ad, bg, L.quote) : '') : `<div style="position:absolute;left:${L.mock.left}px;top:${L.mock.top}px;width:${L.mock.w}px;transform:rotate(${L.mock.rot}deg);display:flex;flex-direction:column">${mocks[ad.mock]()}</div>`}
  <div style="position:absolute;${L.badge.left != null ? `left:${L.badge.left}px` : `right:${L.badge.right}px`};bottom:${L.badge.bottom}px;max-width:${L.badge.maxW}px">${badge(ad, bg, L.badge.s)}</div>
</div>`;
}

const page = (ad, fmt) => `<!doctype html><html lang="af"><head><meta charset="utf-8">
<link rel="stylesheet" href="${FONTS}">
<style>html,body{margin:0}*{box-sizing:border-box}</style></head>
<body>${inner(ad, fmt)}</body></html>`;

const PHASE = { 'a1-terug-skool': 'Terug skool toe (aanloop)', 'a5-geen-tyd': 'Geen tyd (basis)', 'a6-ek-het-geleer': 'Ek het geleer (basis)', 'a7-nie-eksaminator': 'Nie die eksaminator nie (basis)' };
const artboard = (ad, fmt) => {
  const L = LAYOUT[fmt];
  return `<!doctype html>
<html lang="af">
<head>
<meta charset="utf-8">
<title>${ad.id.split('-')[0].toUpperCase()} · ${PHASE[ad.id] ?? ad.id} · ${fmt.replace('x', ':')}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="${FONTS.replaceAll('&', '&amp;')}">
<style>
body{margin:0}
*{box-sizing:border-box}
</style>
</helmet>
${inner(ad, fmt, true)}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${L.W},"height":${L.H}}}'>
class Component extends DCLogic {
  renderVals() { return {}; }
}
</script>
</body>
</html>
`;
};

// ---- Build ------------------------------------------------------------------
const outDir = join(here, setName);

mkdirSync(join(outDir, 'src'), { recursive: true });
mkdirSync(join(outDir, 'canvas'), { recursive: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ deviceScaleFactor: 1 });
for (const ad of ads) {
  for (const fmt of ['1x1', '9x16']) {
    const doc = page(ad, fmt);
    writeFileSync(join(outDir, 'src', `${ad.id}-${fmt}.html`), doc);
    writeFileSync(join(outDir, 'canvas', `Ad-${ad.id}-${fmt}.dc.html`), artboard(ad, fmt));
    await tab.setViewportSize({ width: LAYOUT[fmt].W, height: LAYOUT[fmt].H });
    await tab.setContent(doc, { waitUntil: 'networkidle' });
    await tab.evaluate(() => document.fonts.ready);
    await tab.screenshot({ path: join(outDir, `${ad.id}-${fmt}.png`) });
    console.log('wrote', `${ad.id}-${fmt}.png`);
  }
}
await browser.close();
