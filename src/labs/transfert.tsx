import { useEffect, useMemo, useRef, useState } from 'react';
import { Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';
import { base } from './pre';

const FR = ['avion', 'automobile', 'oiseau', 'chat', 'cerf', 'chien', 'grenouille', 'cheval', 'bateau', 'camion'];
const CLASS_COL = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#4a3aa7', '#e87ba4', '#008300', '#e34948', '#6c7593', '#7cc7e8'];
type Cond = { transform: string; prep: string; lo: number[]; hi: number[]; head: number[]; head_acc: number };
type Meta = { per_class: number; cols: number; dims: number[]; labels: number[]; conditions: Cond[] };
type Rep = 'pix' | 'b1' | 'b2' | 'b3';
type Clf = 'knn' | 'proto' | 'ridge';
const REPS: [Rep, string][] = [['pix', 'pixels bruts'], ['b1', 'bloc 1'], ['b2', 'bloc 2'], ['b3', 'bloc 3']];
const TRANSFORMS: [string, string][] = [['aucune', 'aucune'], ['gris', 'gris'], ['flou', 'flou'], ['bruit', 'bruit'], ['rotation', 'tournées'], ['inverse', 'négatif']];
const PREPS: [string, string][] = [['correct', 'correct'], ['sans_normalisation', 'oubli de la normalisation'], ['0_255', 'pixels en 0–255'], ['bgr', 'canaux BGR']];
const SHOTS = [1, 2, 3, 5, 10, 20, 30];
const N = 400, PIX = 32 * 32 * 3;

/** The image transforms of scripts/transfer_features.py, bit for bit. */
function transformImage(img: Float64Array, kind: string, n: number): Float64Array {
  const out = new Float64Array(PIX);
  if (kind === 'gris') { for (let p = 0; p < 1024; p++) { const g = 0.299 * img[3 * p] + 0.587 * img[3 * p + 1] + 0.114 * img[3 * p + 2]; out[3 * p] = out[3 * p + 1] = out[3 * p + 2] = g; } return out; }
  if (kind === 'inverse') { for (let i = 0; i < PIX; i++) out[i] = 1 - img[i]; return out; }
  if (kind === 'rotation') { for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) for (let c = 0; c < 3; c++) out[(i * 32 + j) * 3 + c] = img[(j * 32 + 31 - i) * 3 + c]; return out; }
  if (kind === 'flou') {
    let cur = img;
    for (let rep = 0; rep < 2; rep++) for (const axis of [0, 1]) {
      const nx = new Float64Array(PIX);
      for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let d = -1; d <= 1; d++) { const ii = axis === 0 ? Math.min(31, Math.max(0, i + d)) : i, jj = axis === 1 ? Math.min(31, Math.max(0, j + d)) : j; s += cur[(ii * 32 + jj) * 3 + c]; }
        nx[(i * 32 + j) * 3 + c] = s / 3;
      }
      cur = nx;
    }
    return cur;
  }
  if (kind === 'bruit') {
    for (let k = 0; k < PIX; k++) { const h = Math.imul(n * PIX + k, 2654435761 | 0) >>> 0; const u = (h >>> 8) / 16777216; out[k] = Math.min(1, Math.max(0, img[k] + (u - 0.5) * 0.5)); }
    return out;
  }
  out.set(img); return out;
}
const unit = (v: Float64Array) => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; for (let i = 0; i < v.length; i++) v[i] /= s; return v; };
function gram(V: Float64Array[]): Float64Array {
  const G = new Float64Array(N * N);
  for (let i = 0; i < N; i++) for (let j = i; j < N; j++) { let s = 0; const a = V[i], b = V[j]; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; G[i * N + j] = G[j * N + i] = s; }
  return G;
}
/** Solve (K + λI) A = Y by Cholesky; K is n × n, Y is n × 10. */
function ridgeSolve(K: Float64Array, n: number, Y: Float64Array, lam: number): Float64Array {
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = K[i * n + j] + (i === j ? lam : 0);
    for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
    L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j * n + j];
  }
  const A = new Float64Array(n * 10);
  for (let c = 0; c < 10; c++) {
    const z = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = Y[i * 10 + c]; for (let k = 0; k < i; k++) s -= L[i * n + k] * z[k]; z[i] = s / L[i * n + i]; }
    for (let i = n - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * A[k * 10 + c]; A[i * 10 + c] = s / L[i * n + i]; }
  }
  return A;
}
function evaluate(G: Float64Array, y: number[], shots: number, clf: Clf, draws: number, seed: number): number {
  let tot = 0;
  for (let d = 0; d < draws; d++) {
    const r = rng(seed * 1000 + shots * 37 + d);
    const tr: number[] = [];
    for (let c = 0; c < 10; c++) {
      const idx = y.map((v, i) => (v === c ? i : -1)).filter((i) => i >= 0);
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r.u() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      tr.push(...idx.slice(0, shots));
    }
    const inTr = new Uint8Array(N); tr.forEach((i) => (inTr[i] = 1));
    const te = y.map((_, i) => i).filter((i) => !inTr[i]);
    let ok = 0;
    if (clf === 'knn') {
      for (const i of te) { let b = -Infinity, bj = 0; for (const j of tr) { const s = G[i * N + j]; if (s > b) { b = s; bj = j; } } if (y[bj] === y[i]) ok++; }
    } else if (clf === 'proto') {
      const norm = new Float64Array(10);
      for (let c = 0; c < 10; c++) { const m = tr.filter((j) => y[j] === c); let s = 0; for (const a of m) for (const b of m) s += G[a * N + b]; norm[c] = Math.sqrt(s) || 1; }
      for (const i of te) { const sc = new Float64Array(10); for (const j of tr) sc[y[j]] += G[i * N + j]; let b = -Infinity, bc = 0; for (let c = 0; c < 10; c++) { const v = sc[c] / norm[c]; if (v > b) { b = v; bc = c; } } if (bc === y[i]) ok++; }
    } else {
      const n = tr.length, K = new Float64Array(n * n), Y = new Float64Array(n * 10);
      tr.forEach((a, p) => { tr.forEach((b, q) => (K[p * n + q] = G[a * N + b] + 1)); Y[p * 10 + y[a]] = 1; });
      const A = ridgeSolve(K, n, Y, 0.1);
      for (const i of te) { const sc = new Float64Array(10); tr.forEach((j, p) => { const k = G[i * N + j] + 1; for (let c = 0; c < 10; c++) sc[c] += k * A[p * 10 + c]; }); let b = -Infinity, bc = 0; for (let c = 0; c < 10; c++) if (sc[c] > b) { b = sc[c]; bc = c; } if (bc === y[i]) ok++; }
    }
    tot += ok / te.length;
  }
  return tot / draws;
}
/** Two leading components of the centred Gram matrix (kernel PCA with a linear kernel), by power iteration. */
function pca2(G: Float64Array): [Float64Array, Float64Array] {
  const K = new Float64Array(N * N), row = new Float64Array(N); let all = 0;
  for (let i = 0; i < N; i++) { let s = 0; for (let j = 0; j < N; j++) s += G[i * N + j]; row[i] = s / N; all += s; }
  all /= N * N;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) K[i * N + j] = G[i * N + j] - row[i] - row[j] + all;
  const comps: Float64Array[] = [], lams: number[] = [];
  for (let c = 0; c < 2; c++) {
    let v = new Float64Array(N).map((_, i) => Math.sin(i * (c + 1.3) + 0.7)), lam = 0;
    for (let it = 0; it < 120; it++) {
      const w = new Float64Array(N);
      for (let i = 0; i < N; i++) { let s = 0; for (let j = 0; j < N; j++) s += K[i * N + j] * v[j]; w[i] = s; }
      for (const p of comps) { let d = 0; for (let i = 0; i < N; i++) d += w[i] * p[i]; for (let i = 0; i < N; i++) w[i] -= d * p[i]; }
      lam = Math.sqrt(w.reduce((s, x) => s + x * x, 0)) || 1;
      v = w.map((x) => x / lam);
    }
    comps.push(v); lams.push(lam);
  }
  return [comps[0].map((x) => x * Math.sqrt(lams[0])), comps[1].map((x) => x * Math.sqrt(lams[1]))];
}

/** Transfer learning with the frozen VGG of mini-project MP5: linear probe, k-NN and prototypes on its features, against raw pixels. */
export default function Transfert() {
  const pal = usePalette();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [feats, setFeats] = useState<Uint8Array | null>(null);
  const [imgs, setImgs] = useState<Float64Array[] | null>(null);
  const [err, setErr] = useState('');
  const [tf, setTf] = useState('aucune');
  const [prep, setPrep] = useState('correct');
  const [rep, setRep] = useState<Rep>('b3');
  const [clf, setClf] = useState<Clf>('proto');
  const [shots, setShots] = useState(5);
  const sprite = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    const b = base();
    Promise.all([
      fetch(`${b}samples/cifar_transfer.json`).then((r) => r.json()),
      fetch(`${b}samples/cifar_transfer.bin`).then((r) => r.arrayBuffer()),
      new Promise<HTMLImageElement>((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ko; im.src = `${b}samples/cifar_transfer.webp`; }),
    ]).then(([m, buf, im]) => {
      sprite.current = im;
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const cx = c.getContext('2d', { willReadFrequently: true })!; cx.drawImage(im, 0, 0);
      const data = cx.getImageData(0, 0, im.width, im.height).data;
      const out: Float64Array[] = [];
      for (let n = 0; n < N; n++) {
        const r0 = Math.floor(n / m.cols) * 32, c0 = (n % m.cols) * 32, a = new Float64Array(PIX);
        for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) for (let ch = 0; ch < 3; ch++) a[(i * 32 + j) * 3 + ch] = data[((r0 + i) * im.width + c0 + j) * 4 + ch] / 255;
        out.push(a);
      }
      setMeta(m); setFeats(new Uint8Array(buf)); setImgs(out);
    }).catch((e) => setErr(String(e?.message ?? e)));
  }, []);
  const ci = meta ? meta.conditions.findIndex((c) => c.transform === tf && c.prep === prep) : -1;
  const transformed = useMemo(() => (imgs ? imgs.map((a, n) => transformImage(a, tf, n)) : null), [imgs, tf]);
  const cache = useRef(new Map<string, Float64Array>());
  const getGram = (r: Rep): Float64Array | null => {
    if (!meta || !feats || !transformed || ci < 0) return null;
    const key = r === 'pix' ? `pix-${tf}` : `${r}-${ci}`;
    const hit = cache.current.get(key); if (hit) return hit;
    let V: Float64Array[];
    if (r === 'pix') {
      V = transformed.map((a) => {
        const v = new Float64Array(768);
        for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) for (let c = 0; c < 3; c++) {
          v[(i * 16 + j) * 3 + c] = (a[((2 * i) * 32 + 2 * j) * 3 + c] + a[((2 * i) * 32 + 2 * j + 1) * 3 + c] + a[((2 * i + 1) * 32 + 2 * j) * 3 + c] + a[((2 * i + 1) * 32 + 2 * j + 1) * 3 + c]) / 4;
        }
        const m = v.reduce((s, x) => s + x, 0) / v.length;
        for (let i = 0; i < v.length; i++) v[i] -= m;
        return unit(v);
      });
    } else {
      const [d0, d1] = r === 'b1' ? [0, 16] : r === 'b2' ? [16, 48] : [48, 112];
      const C = meta.conditions[ci], off = ci * N * 112;
      V = Array.from({ length: N }, (_, n) => {
        const v = new Float64Array(d1 - d0);
        for (let k = d0; k < d1; k++) v[k - d0] = C.lo[k] + (feats[off + n * 112 + k] / 255) * (C.hi[k] - C.lo[k]);
        return unit(v);
      });
    }
    const G = gram(V); cache.current.set(key, G); return G;
  };
  const curves = useMemo(() => {
    if (!meta || ci < 0 || !transformed) return null;
    const out = {} as Record<Rep, number[]>;
    for (const [r] of REPS) { const G = getGram(r)!; out[r] = SHOTS.map((s) => evaluate(G, meta.labels, s, clf, clf === 'ridge' ? 5 : 12, 7)); }
    return out;
  }, [meta, ci, transformed, clf]);
  const now = useMemo(() => {
    if (!meta || ci < 0 || !transformed) return null;
    return Object.fromEntries(REPS.map(([r]) => [r, evaluate(getGram(r)!, meta.labels, shots, clf, clf === 'ridge' ? 5 : 12, 11)])) as Record<Rep, number>;
  }, [meta, ci, transformed, clf, shots]);
  const map = useMemo(() => { const G = getGram(rep); return G ? pca2(G) : null; }, [rep, ci, transformed, meta]);
  const thumbs = useMemo(() => {
    if (!transformed) return null;
    const c = document.createElement('canvas'); c.width = 640; c.height = 640;
    const cx = c.getContext('2d')!, img = cx.createImageData(640, 640);
    transformed.forEach((a, n) => {
      const r0 = Math.floor(n / 20) * 32, c0 = (n % 20) * 32;
      for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) { const q = ((r0 + i) * 640 + c0 + j) * 4; for (let ch = 0; ch < 3; ch++) img.data[q + ch] = a[(i * 32 + j) * 3 + ch] * 255; img.data[q + 3] = 255; }
    });
    cx.putImageData(img, 0, 0);
    return c;
  }, [transformed]);
  const repCol: Record<Rep, string> = { pix: pal.ink3, b1: pal.aqua, b2: pal.blue, b3: pal.violet };
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    if (!curves || !meta || ci < 0) return;
    const wide = W > 700;
    const w1 = wide ? W * 0.46 : W, h1 = wide ? H : H * 0.5;
    const lx = (s: number) => Math.log(s);
    const pl = new Plot(ctx, w1, h1, pal, [lx(1) - 0.1, lx(30) + 0.1], [0, 1], [40, 12, 14, 30]);
    pl.axes({ xt: [], yt: [0, 0.2, 0.4, 0.6, 0.8, 1], ylabel: 'accuracy (test)' });
    SHOTS.forEach((s) => pl.text(String(s), lx(s), -0.035, pal.ink2, 'center', 'top', 11));
    pl.text('images étiquetées par classe', lx(30), 0.03, pal.ink2, 'right', 'bottom', 11.5);
    pl.hline(0.1, pal.ink3, 1, [1, 4]);
    pl.hline(meta.conditions[ci].head_acc, pal.orange, 1.6, [7, 4]);
    for (const [r] of REPS) pl.line(SHOTS.map(lx), curves[r], repCol[r], r === rep ? 3.6 : 1.8);
    for (const [r] of REPS) if (now) pl.dot(lx(shots), now[r], repCol[r], r === rep ? 6 : 4, '#fff');
    pl.vline(lx(shots), pal.ink3, 1, [2, 3]);
    ctx.save();
    if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const W2 = wide ? W - w1 : W, H2 = wide ? H : H - h1;
    if (map && thumbs) {
      const [a, b] = map;
      const ext = (v: Float64Array) => { const s = Array.from(v).sort((x, y) => x - y); return [s[4], s[N - 5]]; };
      const [ax0, ax1] = ext(a), [by0, by1] = ext(b);
      const sz = Math.max(12, Math.min(22, W2 / 26));
      const X = (v: number) => 10 + sz / 2 + ((v - ax0) / (ax1 - ax0 || 1)) * (W2 - 20 - sz), Y = (v: number) => H2 - 10 - sz / 2 - ((v - by0) / (by1 - by0 || 1)) * (H2 - 34 - sz);
      ctx.imageSmoothingEnabled = true;
      for (let n = 0; n < N; n++) {
        const x = Math.max(sz / 2, Math.min(W2 - sz / 2, X(a[n]))), y = Math.max(24 + sz / 2, Math.min(H2 - sz / 2, Y(b[n])));
        ctx.drawImage(thumbs, (n % 20) * 32, Math.floor(n / 20) * 32, 32, 32, x - sz / 2, y - sz / 2, sz, sz);
        ctx.strokeStyle = CLASS_COL[meta.labels[n]]; ctx.lineWidth = 2; ctx.strokeRect(x - sz / 2, y - sz / 2, sz, sz);
      }
      ctx.fillStyle = pal.ink2; ctx.font = '12px "Atkinson Hyperlegible Next", system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(`Les 400 images vues par ${REPS.find((x) => x[0] === rep)![1]} (2 premières composantes)`, 10, 6);
    }
    ctx.restore();
  }, [pal, curves, now, map, thumbs, rep, shots, ci]);
  const cond = meta && ci >= 0 ? meta.conditions[ci] : null;
  useChallenge('un-exemple', shots === 1 && !!now && now.b3 >= 0.6);
  useChallenge('pretraitement', !!cond && cond.head_acc < 0.15);
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.6rem' }}>
        <Stage height={500} overlay={err ? `Les images n'ont pas pu se charger : ${err}` : !meta ? 'Chargement des 400 images et des features du VGG…' : undefined}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Courbes d'apprentissage selon la représentation, et carte des images" /></Stage>
        <div className="legend">{FR.map((c, i) => <span key={c}><i style={{ background: CLASS_COL[i], height: '.6rem' }} />{c}</span>)}</div>
      </div>
      <Controls>
        <Seg label="Domaine des nouvelles images" value={tf} onChange={(v) => { setTf(v); if (v !== 'aucune') setPrep('correct'); }} options={TRANSFORMS} />
        <Seg label="Prétraitement donné au backbone" value={prep} onChange={(v) => { setPrep(v); if (v !== 'correct') setTf('aucune'); }} options={PREPS} />
        <Seg label="Tête entraînée sur les embeddings" value={clf} onChange={setClf} options={[['knn', 'k-NN (1 voisin)'], ['proto', 'prototypes'], ['ridge', 'linear probe']]} />
        <Seg label="Représentation mise en avant" value={rep} onChange={setRep} options={REPS} />
        <Slider label="Images étiquetées par classe" value={shots} min={1} max={30} step={1} onChange={(v) => setShots(Math.round(v))} format={(v) => String(v)} />
        <Legend items={[[pal.ink3, 'pixels bruts (768 nombres)'], [pal.aqua, 'bloc 1 (16)'], [pal.blue, 'bloc 2 (32)'], [pal.violet, 'bloc 3 (64)'], [pal.orange, 'tête d\'origine, sans réentraîner', 'dash']]} />
        {now && cond && <Readout>
          avec {shots} image{shots > 1 ? 's' : ''} par classe :<br />
          {REPS.map(([r, l]) => <span key={r}>{l} : <b>{fr(100 * now[r], 1)} %</b><br /></span>)}
          tête d'origine du VGG : {fr(100 * cond.head_acc, 1)} % ; hasard : 10 %
        </Readout>}
      </Controls>
    </div>
  );
}
