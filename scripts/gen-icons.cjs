// 로고 SVG 로 PWA 아이콘(PNG)을 만든다. Chromium 이 깔린 환경에서만 돈다:
//   node scripts/gen-icons.cjs
// 결과는 public/icons 에 커밋해 두므로 로고가 바뀔 때만 다시 돌리면 된다.
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');

const { chromium } = require('playwright');

const out = join(__dirname, '..', 'public', 'icons');

// 28×28 로고의 안쪽 그림(투표용지와 투표함)
const glyph = `<g transform="translate(5.1 4.6) scale(.278)"><rect x="13" y="3" width="38" height="34" rx="6" fill="#FFFFFF" opacity=".5"/><path d="M26.6 15.6l3.9 3.9 7.2-7.6" fill="none" stroke="#FFFFFF" stroke-width="3.7" stroke-linecap="round" stroke-linejoin="round"/><rect x="6" y="28" width="52" height="31" rx="9" fill="#FFFFFF"/><rect x="12.5" y="33.5" width="39" height="4.6" rx="2.3" fill="#2457E6"/></g>`;

/** rounded: 모서리가 둥근 아이콘. full: 가장자리까지 채운 아이콘(마스크용·iOS 용). */
const svg = (size, kind) => {
  // 마스크 아이콘은 가운데 80% 안전 영역 안에 그림이 들어가야 한다
  const scale = kind === 'maskable' ? 0.72 : 1;
  const offset = (28 * (1 - scale)) / 2;
  const bg =
    kind === 'rounded'
      ? '<rect width="28" height="28" rx="8" fill="#2457E6"/>'
      : '<rect width="28" height="28" fill="#2457E6"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28" fill="none">${bg}<g transform="translate(${offset} ${offset}) scale(${scale})">${glyph}</g></svg>`;
};

const icons = [
  { file: 'icon-192.png', size: 192, kind: 'rounded' },
  { file: 'icon-512.png', size: 512, kind: 'rounded' },
  { file: 'maskable-512.png', size: 512, kind: 'maskable' },
  { file: 'apple-touch-icon.png', size: 180, kind: 'full' },
];

(async () => {
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const icon of icons) {
    const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg(icon.size, icon.kind)}`,
    );
    await page.screenshot({ path: join(out, icon.file), omitBackground: true });
    await page.close();
    console.log(icon.file);
  }
  await browser.close();
})();
