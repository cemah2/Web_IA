#!/usr/bin/env node
// Checks the built site (dist/) before it is published: every page and every lab opens without a JavaScript error,
// the 3D labs really draw something, no internal link points to a missing file, and the site works offline.
// Usage: node tests/smoke.mjs [--only slug1,slug2] — exit code 1 on any failure, so the deployment stops.
import { createServer } from 'node:http';
import { readFile, stat, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const DIST = new URL('../dist/', import.meta.url).pathname;
const BASE = '/Web_IA/';
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.bin': 'application/octet-stream', '.ipynb': 'application/json', '.md': 'text/markdown; charset=utf-8', '.py': 'text/x-python', '.sqlite': 'application/octet-stream', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };

/** A static server for dist/ under /Web_IA/, as on GitHub Pages. */
function serve() {
  const server = createServer(async (req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!url.startsWith(BASE)) { res.writeHead(404); return res.end(); }
    let p = join(DIST, url.slice(BASE.length));
    try { if ((await stat(p)).isDirectory()) p = join(p, 'index.html'); } catch { /* 404 below */ }
    try {
      const body = await readFile(p);
      res.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(await readFile(join(DIST, '404.html')).catch(() => '')); }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p); else yield p;
  }
}

const failures = [];
const fail = (what, why) => { failures.push(`${what} : ${why}`); console.log(`ÉCHEC ${what} : ${why}`); };
const IGNORED = /GPU stall|GL Driver Message|WebGL: INVALID|Automatic fallback to software WebGL|THREE\.Clock|net::ERR_|Failed to load resource/;

async function checkLinks() {
  let n = 0;
  for await (const f of walk(DIST)) {
    if (!f.endsWith('.html')) continue;
    const html = await readFile(f, 'utf8');
    for (const m of html.matchAll(/(?:href|src)="(\/Web_IA\/[^"#?]*)/g)) {
      n++;
      let p = join(DIST, decodeURIComponent(m[1]).slice(BASE.length));
      if (m[1].endsWith('/')) p = join(p, 'index.html');
      if (!existsSync(p)) fail('lien', `${m[1]} (dans ${f.slice(DIST.length)})`);
    }
  }
  console.log(`${n} liens internes vérifiés`);
}

/** Standard deviation of the luminance of a PNG: a blank canvas is close to 0. */
function spread(buf) {
  const png = PNG.sync.read(buf);
  let s = 0, s2 = 0, k = 0;
  for (let i = 0; i < png.data.length; i += 16) { const y = 0.3 * png.data[i] + 0.59 * png.data[i + 1] + 0.11 * png.data[i + 2]; s += y; s2 += y * y; k++; }
  return Math.sqrt(Math.max(0, s2 / k - (s / k) ** 2));
}

async function checkPage(browser, origin, path, lab) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)));
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORED.test(m.text())) errors.push(m.text()); });
  try {
    const res = await page.goto(origin + BASE + path, { waitUntil: 'networkidle', timeout: 60_000 });
    if (!res || res.status() !== 200) fail(path, `statut ${res?.status()}`);
    if (lab) {
      await page.waitForFunction(() => { const r = document.querySelector('.lab-root'); return r && !/Chargement du lab/.test(r.textContent ?? ''); }, null, { timeout: 30_000 });
      await page.waitForTimeout(1500);
      const text = await page.locator('.lab-root').innerText();
      if (/n'a pas pu démarrer|introuvable/.test(text)) fail(path, 'le lab ne démarre pas');
      if (/La vue 3D a besoin de WebGL/.test(text)) fail(path, 'WebGL indisponible dans le test : la vue 3D n\'a pas été vérifiée');
      if (lab === '3D') {
        const canvas = page.locator('.lab-root canvas[data-engine]').first();
        if (!(await canvas.count())) console.log(`note ${path} : pas de scène 3D dans la vue par défaut`);
        else {
          await canvas.scrollIntoViewIfNeeded();
          await page.waitForTimeout(800);
          const sd = spread(await canvas.screenshot());
          if (process.env.DEBUG) console.log(path, 'écart', sd.toFixed(1));
          if (sd < 3) fail(path, `la scène 3D est vide (écart ${sd.toFixed(1)})`);
        }
      }
    }
    for (const e of errors) fail(path, e.slice(0, 200));
  } catch (e) { fail(path, String(e.message ?? e).split('\n')[0]); }
  await page.close();
}

/** Offline: a visited lab reopens without network, an unknown page shows the fallback, the full copy downloads. */
async function checkOffline(browser, origin) {
  for (const f of ['sw.js', 'offline-pack.json']) if (!existsSync(join(DIST, f))) return fail('hors ligne', `${f} absent (node scripts/pwa.mjs)`);
  const pack = JSON.parse(await readFile(join(DIST, 'offline-pack.json'), 'utf8'));
  for (const g of Object.values(pack.groups)) for (const [p] of g.files) {
    const f = p === '' || p.endsWith('/') ? join(DIST, p, 'index.html') : join(DIST, p);
    if (!existsSync(f)) fail('hors ligne', `${p} est dans la copie mais absent du site`);
  }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const step = async (what, fn) => { try { await fn(); } catch (e) { fail('hors ligne', `${what} : ${String(e.message ?? e).split('\n')[0]}`); } };
  await step('installation', async () => {
    await page.goto(origin + BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.goto(origin + BASE + 'labs/knn/', { waitUntil: 'networkidle' });
  });
  await ctx.setOffline(true);
  await step('lab déjà ouvert, sans réseau', async () => {
    await page.goto(origin + BASE + 'labs/knn/', { waitUntil: 'load' });
    await page.waitForSelector('.lab-root canvas', { timeout: 15_000 });
  });
  await step('page jamais ouverte, sans réseau', async () => {
    await page.goto(origin + BASE + 'glossaire/', { waitUntil: 'load' });
    if (!/Pas de connexion/.test(await page.title())) throw new Error(`titre « ${await page.title()} » au lieu de la page de secours`);
  });
  await ctx.setOffline(false);
  await step('copie complète', async () => {
    await page.goto(origin + BASE + 'hors-ligne/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Télécharger tout le site' }).click();
    await page.getByText('La copie hors ligne est complète').waitFor({ timeout: 120_000 });
    await ctx.setOffline(true);
    await page.goto(origin + BASE + 'chapitres/maths/m12d/', { waitUntil: 'load' });
    if (/Pas de connexion/.test(await page.title())) throw new Error('un chapitre de la copie ne s\'ouvre pas sans réseau');
  });
  await ctx.close();
  console.log('hors ligne vérifié');
}

/** JupyterLite: no solution among its files, every chapter link points to a notebook, a notebook opens. */
async function checkJupyterLite(browser, origin) {
  const lite = join(DIST, 'jupyterlite');
  if (!existsSync(lite)) { console.log('note : pas de JupyterLite dans dist/ (python3 scripts/jupyterlite.py)'); return; }
  for await (const f of walk(join(lite, 'files'))) {
    if (/solution|mymath_ref|mes_reponses/i.test(f.slice(lite.length))) fail('jupyterlite', `fichier de solution publié : ${f.slice(lite.length)}`);
  }
  let n = 0;
  for (const dir of await readdir(join(DIST, 'chapitres', 'maths'))) {
    const html = await readFile(join(DIST, 'chapitres', 'maths', dir, 'index.html'), 'utf8').catch(() => '');
    for (const m of html.matchAll(/jupyterlite\/notebooks\/index\.html\?path=([^"&]+)/g)) {
      n++;
      if (!existsSync(join(lite, 'files', decodeURIComponent(m[1])))) fail('jupyterlite', `notebook absent : ${m[1]} (chapitre ${dir})`);
    }
  }
  const page = await browser.newPage();
  try {
    await page.goto(`${origin}${BASE}jupyterlite/notebooks/index.html?path=workbookMaths/chapitres/m18_retropropagation/03_notebook.ipynb`, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForSelector('.jp-Notebook .jp-Cell', { timeout: 60_000 });
  } catch (e) { fail('jupyterlite', `le notebook ne s'ouvre pas : ${String(e.message ?? e).split('\n')[0]}`); }
  await page.close();
  console.log(`JupyterLite vérifié (${n} liens de chapitre)`);
}

const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now();
if (!only) await checkLinks();
if (!existsSync(join(DIST, 'pagefind', 'pagefind.js'))) fail('recherche', 'index Pagefind absent');
if (!only) await checkOffline(browser, origin);
if (!only) await checkJupyterLite(browser, origin);

const labsDir = join(DIST, 'labs');
const slugs = (await readdir(labsDir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).filter((s) => !only || only.includes(s));
const techs = Object.fromEntries(await Promise.all(slugs.map(async (s) => {
  const html = await readFile(join(labsDir, s, 'index.html'), 'utf8');
  return [s, html.match(/data-tech="([^"]+)"/)?.[1] ?? '2D'];
})));
const pages = only ? [] : ['', 'parcours/', 'chapitres/', 'chapitres/ia/1/', 'chapitres/maths/m12d/', 'labs/', 'explorateurs/', 'carte/', 'glossaire/', 'formulaire/', 'revision/', 'projets/', 'progression/', 'a-propos/', 'hors-ligne/', 'pas-de-connexion/']
  .filter((p) => existsSync(join(DIST, p, 'index.html')));
const jobs = [...pages.map((p) => [p, null]), ...slugs.map((s) => [`labs/${s}/`, techs[s]])];
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < jobs.length) { const [p, t] = jobs[next++]; await checkPage(browser, origin, p, t); }
}));
await browser.close();
server.close();
console.log(`${pages.length} pages et ${slugs.length} labs vérifiés en ${((Date.now() - t0) / 1000).toFixed(0)} s ; ${failures.length} problème(s).`);
process.exit(failures.length ? 1 : 0);
