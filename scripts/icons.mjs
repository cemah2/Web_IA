// Renders the app icons (PNG) from the favicon drawing. Run once: node scripts/icons.mjs
import { chromium } from 'playwright';
const drawing = (pad) => `
  <rect width="32" height="32" rx="${pad ? 0 : 6}" fill="#f6f8fb"/>
  <g transform="translate(${16 - 16 * (1 - pad)} ${16 - 16 * (1 - pad)}) scale(${1 - pad})">
    <path d="M-40 8h112M-40 16h112M-40 24h112" stroke="#bcc6dc" stroke-width="1"/>
    <path d="M8 -40v112" stroke="#e34948" stroke-width="2"/>
    <circle cx="16" cy="16" r="5" fill="#13936a"/><circle cx="24" cy="16" r="5" fill="#2a78d6"/>
  </g>`;
const out = [
  ['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['apple-touch-icon.png', 180, 0.12, true], ['maskable-512.png', 512, 0.22, true],
];
const b = await chromium.launch(); const p = await b.newPage();
for (const [name, size, pad, square] of out) {
  await p.setViewportSize({ width: size, height: size });
  const inner = drawing(square ? pad : 0);
  await p.setContent(`<html><body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}">${inner}</svg></body></html>`);
  await p.screenshot({ path: `public/icons/${name}`, omitBackground: true });
}
await b.close();
