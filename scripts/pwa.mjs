// After the build: writes dist/sw.js (service worker) and dist/offline-pack.json (files to keep offline).
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = 'dist';
const BASE = '/Web_IA/';
const BIG = 5 * 1024 * 1024; // bundles over 5 MB (the ONNX runtime) are only kept if a lab uses them

const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

const files = [];
for (const p of walk(DIST)) {
  const rel = relative(DIST, p).split('\\').join('/');
  if (rel === 'sw.js' || rel === 'offline-pack.json' || rel === '404.html' || rel.startsWith('jupyterlite/')) continue;
  const buf = readFileSync(p);
  const size = buf.length;
  if (rel.startsWith('_astro/') && size > BIG) continue;
  const path = rel === 'index.html' ? '' : rel.endsWith('/index.html') ? rel.slice(0, -10) : rel;
  const group = /^wb\/(ia|maths)\//.test(rel) ? 'figures' : 'base';
  files.push({ path, hash: createHash('sha1').update(buf).digest('hex').slice(0, 10), size, group });
}
files.sort((a, b) => a.path.localeCompare(b.path));
const version = createHash('sha1').update(files.map((f) => f.path + f.hash).join('\n')).digest('hex').slice(0, 12);

const groups = {};
for (const f of files) {
  const g = (groups[f.group] ||= { bytes: 0, files: [] });
  g.bytes += f.size;
  g.files.push([f.path, f.hash, f.size]);
}
writeFileSync(join(DIST, 'offline-pack.json'), JSON.stringify({ version, date: new Date().toISOString(), base: BASE, groups }));

// Installed with the worker: the home page, the offline pages and what they need to display.
const corePages = ['', 'hors-ligne/', 'pas-de-connexion/'];
const core = new Set(['manifest.webmanifest', 'favicon.svg', 'icons/icon-192.png'].map((p) => BASE + p));
// Follows the static imports of scripts and the fonts of stylesheets (woff2 only, what current browsers load).
const follow = (asset) => {
  if (core.has(asset)) return;
  core.add(asset);
  const file = join(DIST, asset.slice(BASE.length));
  const text = readFileSync(file, 'utf8');
  if (asset.endsWith('.js')) {
    for (const m of text.matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) follow(BASE + '_astro/' + m[1]);
  } else if (asset.endsWith('.css')) {
    for (const m of text.matchAll(/url\(["']?([^)"']+\.woff2)["']?\)/g)) {
      const name = m[1].split('/').pop();
      if (/latin-(400|700)-normal|latin-400-italic|KaTeX_(Main|Math)-(Regular|Italic)/.test(name)) follow(BASE + '_astro/' + name);
    }
  }
};
for (const p of corePages) {
  core.add(BASE + p);
  const html = readFileSync(join(DIST, p, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:href|src|component-url|renderer-url|before-hydration-url)="(\/Web_IA\/_astro\/[^"]+)"/g)) follow(m[1]);
}
const assets = files.filter((f) => f.path.startsWith('_astro/')).map((f) => BASE + f.path);
const big = walk(join(DIST, '_astro')).filter((p) => statSync(p).size > BIG).map((p) => BASE + relative(DIST, p).split('\\').join('/'));

const atlas = { version, base: BASE, core: [...core], assets: [...assets, ...big] };
const template = readFileSync('scripts/sw-template.js', 'utf8');
writeFileSync(join(DIST, 'sw.js'), `const ATLAS = ${JSON.stringify(atlas)};\n${template}`);

const mb = (n) => (n / 1048576).toFixed(1);
const coreBytes = [...core].filter((u) => u.includes('/_astro/')).reduce((a, u) => a + statSync(join(DIST, u.slice(BASE.length))).size, 0);
console.log(`sw.js version ${version}: ${core.size} fichiers à l'installation (${mb(coreBytes)} Mo de scripts et styles) ; copie hors ligne ${mb(groups.base.bytes)} Mo + figures ${mb(groups.figures?.bytes || 0)} Mo (${files.length} fichiers)`);
