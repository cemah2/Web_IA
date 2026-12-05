import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Html, Scene } from './three-common';
import { Btn, Check, Controls, Readout, Slider, Stage, fr, usePalette } from './ui';
import { useChallenge } from './challenge';

const FR = ['avion', 'automobile', 'oiseau', 'chat', 'cerf', 'chien', 'grenouille', 'cheval', 'bateau', 'camion'];
type Layer = { type: string; cin?: number; cout?: number; k?: number; w?: number; b?: number; in?: number; out?: number; stage?: number };
export type Model = { layers: Layer[]; mean: number[]; std: number[]; classes: string[]; W: Float32Array; metrics: any };
type Act = { c: number; h: number; w: number; data: Float32Array };

const base = () => (import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : import.meta.env.BASE_URL + '/');

/** Forward pass in plain JavaScript: conv 3 × 3 (padding 1, BatchNorm folded), ReLU, max-pool 2, global average, linear. */
export function forward(m: Model, img: Float32Array): { logits: Float32Array; acts: Act[] } {
  let x: Act = { c: 3, h: 32, w: 32, data: img };
  const acts: Act[] = [];
  const W = m.W;
  for (const L of m.layers) {
    if (L.type === 'conv') {
      const { cin = 0, cout = 0 } = L, H = x.h, Wd = x.w;
      const out = new Float32Array(cout * H * Wd);
      const wo = L.w!, bo = L.b!;
      for (let o = 0; o < cout; o++) {
        const bias = W[bo + o];
        const oo = o * H * Wd;
        for (let i = 0; i < H * Wd; i++) out[oo + i] = bias;
        for (let c = 0; c < cin; c++) {
          const xc = c * H * Wd;
          for (let u = 0; u < 3; u++) for (let v = 0; v < 3; v++) {
            const k = W[wo + ((o * cin + c) * 3 + u) * 3 + v];
            if (k === 0) continue;
            for (let i = 0; i < H; i++) {
              const ii = i + u - 1;
              if (ii < 0 || ii >= H) continue;
              const row = xc + ii * Wd, orow = oo + i * Wd;
              const j0 = Math.max(0, 1 - v), j1 = Math.min(Wd, Wd + 1 - v);
              for (let j = j0; j < j1; j++) out[orow + j] += k * x.data[row + j + v - 1];
            }
          }
        }
      }
      x = { c: cout, h: H, w: Wd, data: out };
    } else if (L.type === 'relu') {
      const d = x.data;
      for (let i = 0; i < d.length; i++) if (d[i] < 0) d[i] = 0;
      acts.push({ ...x, data: x.data.slice() });
    } else if (L.type === 'maxpool') {
      const H = x.h / 2, Wd = x.w / 2, out = new Float32Array(x.c * H * Wd);
      for (let c = 0; c < x.c; c++) for (let i = 0; i < H; i++) for (let j = 0; j < Wd; j++) {
        const s = c * x.h * x.w + 2 * i * x.w + 2 * j;
        out[c * H * Wd + i * Wd + j] = Math.max(x.data[s], x.data[s + 1], x.data[s + x.w], x.data[s + x.w + 1]);
      }
      x = { c: x.c, h: H, w: Wd, data: out };
    } else if (L.type === 'gap') {
      const out = new Float32Array(x.c);
      for (let c = 0; c < x.c; c++) { let s = 0; for (let i = 0; i < x.h * x.w; i++) s += x.data[c * x.h * x.w + i]; out[c] = s / (x.h * x.w); }
      x = { c: x.c, h: 1, w: 1, data: out };
    } else if (L.type === 'linear') {
      const out = new Float32Array(L.out!);
      for (let o = 0; o < L.out!; o++) { let s = W[L.b! + o]; for (let i = 0; i < L.in!; i++) s += W[L.w! + o * L.in! + i] * x.data[i]; out[o] = s; }
      x = { c: L.out!, h: 1, w: 1, data: out };
    }
  }
  return { logits: x.data, acts };
}

export async function loadModel(): Promise<Model> {
  const meta = await (await fetch(`${base()}wb/models/cifar_vgg.json`)).json();
  const buf = await (await fetch(`${base()}wb/models/cifar_vgg.bin`)).arrayBuffer();
  return { ...meta, W: new Float32Array(buf) };
}

const softmax = (z: Float32Array) => { const m = Math.max(...z); const e = Array.from(z, (v) => Math.exp(v - m)); const s = e.reduce((a, b) => a + b, 0); return e.map((v) => v / s); };

function FeatureStack({ acts, pal, focus }: { acts: Act[]; pal: any; focus: number }) {
  const planes = useMemo(() => {
    const out: { tex: THREE.DataTexture; pos: [number, number, number]; size: number; layer: number }[] = [];
    acts.forEach((a, li) => {
      const cols = a.c <= 16 ? 4 : 8, rows = Math.ceil(a.c / cols);
      const size = 0.62 * (a.h / 32) + 0.18;
      const gap = size * 1.08;
      let mx = 1e-6; for (const v of a.data) if (v > mx) mx = v;
      for (let c = 0; c < a.c; c++) {
        const buf = new Uint8Array(a.h * a.w * 4);
        const lo = new THREE.Color(pal.dark ? '#10173a' : '#f4f6fa'), hi = new THREE.Color(pal.dark ? '#e9edf8' : '#1b2340'), mid = new THREE.Color(pal.blue);
        for (let i = 0; i < a.h * a.w; i++) {
          const v = Math.min(1, a.data[c * a.h * a.w + i] / mx * 1.6);
          const col = v < 0.5 ? lo.clone().lerp(mid, v * 2) : mid.clone().lerp(hi, (v - 0.5) * 2);
          // texture rows go bottom-up
          const r = a.h - 1 - Math.floor(i / a.w), q = i % a.w, k = (r * a.w + q) * 4;
          buf[k] = col.r * 255; buf[k + 1] = col.g * 255; buf[k + 2] = col.b * 255; buf[k + 3] = 255;
        }
        const tex = new THREE.DataTexture(buf, a.w, a.h, THREE.RGBAFormat);
        tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
        const cx = (c % cols) - (cols - 1) / 2, cy = Math.floor(c / cols) - (rows - 1) / 2;
        out.push({ tex, pos: [li * 2.3 - 5.75, -cy * gap, cx * gap], size, layer: li });
      }
    });
    return out;
  }, [acts, pal]);
  useEffect(() => () => planes.forEach((p) => p.tex.dispose()), [planes]);
  const names = ['conv 1 · 16 × 32²', 'conv 2 · 16 × 32²', 'conv 3 · 32 × 16²', 'conv 4 · 32 × 16²', 'conv 5 · 64 × 8²', 'conv 6 · 64 × 8²'];
  return (
    <group>
      {planes.map((p, i) => (
        <mesh key={i} position={p.pos} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[p.size, p.size]} />
          <meshBasicMaterial map={p.tex} side={THREE.DoubleSide} transparent opacity={focus < 0 || focus === p.layer ? 1 : 0.18} />
        </mesh>
      ))}
      {acts.map((_, li) => (
        <Html key={li} position={[li * 2.3 - 5.75, -(acts[li].c <= 16 ? 1.9 : acts[li].c <= 32 ? 1.5 : 2.4), 0]} center zIndexRange={[5, 0]}><span className="lab-label">{names[li] ?? `couche ${li + 1}`}</span></Html>
      ))}
    </group>
  );
}

export default function CnnCifar() {
  const pal = usePalette();
  const [model, setModel] = useState<Model | null>(null);
  const [err, setErr] = useState('');
  const [sprite, setSprite] = useState<HTMLImageElement | null>(null);
  const [pick, setPick] = useState<{ row: number; col: number } | null>({ row: 3, col: 0 });
  const [custom, setCustom] = useState<ImageData | null>(null);
  const [flip, setFlip] = useState(false);
  const [noise, setNoise] = useState(0);
  const [bright, setBright] = useState(0);
  const [focus, setFocus] = useState(-1);
  const [occl, setOccl] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const preview = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    (async () => {
      try {
        const meta = await (await fetch(`${base()}wb/models/cifar_vgg.json`)).json();
        const buf = await (await fetch(`${base()}wb/models/cifar_vgg.bin`)).arrayBuffer();
        setModel({ ...meta, W: new Float32Array(buf) });
      } catch (e) { setErr('Le modèle n\'a pas pu être chargé.'); }
      const im = new Image();
      im.onload = () => setSprite(im);
      im.src = `${base()}samples/cifar_test_samples.png`;
    })();
  }, []);

  const pixels = useMemo((): Uint8ClampedArray | null => {
    const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
    const ctx = cv.getContext('2d')!;
    if (custom) ctx.putImageData(custom, 0, 0);
    else if (sprite && pick) ctx.drawImage(sprite, pick.col * 32, pick.row * 32, 32, 32, 0, 0, 32, 32);
    else return null;
    const d = ctx.getImageData(0, 0, 32, 32).data;
    const out = new Uint8ClampedArray(d.length);
    let s = 12345;
    const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) {
      const src = (i * 32 + (flip ? 31 - j : j)) * 4, dst = (i * 32 + j) * 4;
      for (let c = 0; c < 3; c++) {
        const g = noise ? (rnd() + rnd() + rnd() - 1.5) * 2 * noise * 255 : 0;
        out[dst + c] = d[src + c] + bright * 255 + g;
      }
      out[dst + 3] = 255;
    }
    return out;
  }, [sprite, pick, custom, flip, noise, bright]);

  const toInput = (px: Uint8ClampedArray, m: Model, patch?: [number, number]) => {
    const x = new Float32Array(3 * 32 * 32);
    for (let c = 0; c < 3; c++) for (let i = 0; i < 1024; i++) {
      let v = px[i * 4 + c] / 255;
      if (patch) { const r = Math.floor(i / 32), q = i % 32; if (r >= patch[0] && r < patch[0] + 8 && q >= patch[1] && q < patch[1] + 8) v = m.mean[c]; }
      x[c * 1024 + i] = (v - m.mean[c]) / m.std[c];
    }
    return x;
  };

  const result = useMemo(() => {
    if (!model || !pixels) return null;
    const t0 = performance.now();
    const { logits, acts } = forward(model, toInput(pixels, model));
    return { probs: softmax(logits), acts, ms: performance.now() - t0 };
  }, [model, pixels]);

  useEffect(() => { setOccl(null); }, [pixels]);

  useEffect(() => {
    const c = preview.current;
    if (!c || !pixels) return;
    const ctx = c.getContext('2d')!;
    const img = new ImageData(new Uint8ClampedArray(pixels), 32, 32);
    const tmp = document.createElement('canvas'); tmp.width = 32; tmp.height = 32; tmp.getContext('2d')!.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(tmp, 0, 0, c.width, c.height);
    if (occl) {
      const mx = Math.max(1e-6, ...occl);
      occl.forEach((v, k) => {
        const r = Math.floor(k / 7), q = k % 7;
        ctx.fillStyle = `rgba(235, 104, 52, ${Math.max(0, v / mx) * 0.75})`;
        ctx.fillRect((q * 4 + 2) * (c.width / 32), (r * 4 + 2) * (c.height / 32), 4 * (c.width / 32), 4 * (c.height / 32));
      });
    }
  }, [pixels, occl]);

  const runOcclusion = async () => {
    if (!model || !pixels || !result) return;
    setBusy(true);
    const top = result.probs.indexOf(Math.max(...result.probs));
    const p0 = result.probs[top];
    const out: number[] = [];
    for (let r = 0; r < 7; r++) for (let q = 0; q < 7; q++) {
      const { logits } = forward(model, toInput(pixels, model, [r * 4, q * 4]));
      out.push(Math.max(0, p0 - softmax(logits)[top]));
      if ((r * 7 + q) % 7 === 6) await new Promise((res) => setTimeout(res, 0));
    }
    setOccl(out); setBusy(false);
  };

  const onFile = (f?: File) => {
    if (!f) return;
    const im = new Image();
    im.onload = () => {
      const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
      const s = Math.min(im.width, im.height);
      const ctx = cv.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 32, 32);
      setCustom(ctx.getImageData(0, 0, 32, 32)); setPick(null);
      URL.revokeObjectURL(im.src);
    };
    im.src = URL.createObjectURL(f);
  };

  const top0 = result ? result.probs.indexOf(Math.max(...result.probs)) : -1;
  useChallenge('erreur', !!result && !!pick && top0 >= 0 && top0 !== pick.row);
  if (err) return <div className="lab-loading">{err}</div>;
  const probs = result?.probs ?? Array(10).fill(0);
  const order = probs.map((p, i) => [p, i] as [number, number]).sort((a, b) => b[0] - a[0]);
  const truth = pick ? FR[pick.row] : null;

  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height={430} overlay={<>Cartes d'activation après chaque ReLU</>} hint="Glisse pour tourner, molette pour zoomer">
          {result ? (
            <Scene pal={pal} camera={[-6.5, 3.2, 8.5]} zUp={false} target={[0, 0, 0]}>
              <group rotation={[0, 0, 0]}><FeatureStack acts={result.acts} pal={pal} focus={focus} /></group>
            </Scene>
          ) : <div className="lab-loading">Chargement du modèle…</div>}
        </Stage>
        <div className="cnn-row" style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: '1rem', alignItems: 'start' }}>
          <div>
            <canvas ref={preview} width={160} height={160} style={{ width: 160, height: 160, imageRendering: 'pixelated', border: '1px solid var(--rule)', borderRadius: 6, background: '#fff' }} aria-label="Image donnée au réseau (32 × 32)" />
            <p className="small muted" style={{ margin: '.3rem 0 0' }}>Ce que voit le réseau : 32 × 32 pixels{truth ? `, vraie classe : ${truth}` : ''}.</p>
          </div>
          <div>
            {order.map(([p, i], k) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '6.5rem minmax(0,1fr) 3.5rem', gap: '.5rem', alignItems: 'center', fontSize: '.9rem', margin: '2px 0' }}>
                <span style={{ fontWeight: k === 0 ? 700 : 400 }}>{FR[i]}</span>
                <span style={{ height: 12, background: 'var(--paper-2)', borderRadius: 3, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: `${p * 100}%`, background: k === 0 ? pal.orange : pal.blue }} /></span>
                <span className="num" style={{ textAlign: 'right' }}>{fr(p * 100, 1)} %</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <Controls>
        <h3>Une image du jeu de test CIFAR-10</h3>
        {sprite ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 2 }}>
            {Array.from({ length: 80 }, (_, k) => {
              const row = Math.floor(k / 8), col = k % 8;
              const sel = pick && pick.row === row && pick.col === col;
              return (
                <button key={k} title={FR[row]} aria-label={`Image ${k + 1}, ${FR[row]}`} onClick={() => { setPick({ row, col }); setCustom(null); }}
                  style={{ padding: 0, border: sel ? `2px solid ${pal.orange}` : '1px solid var(--rule)', borderRadius: 3, aspectRatio: '1', backgroundImage: `url(${sprite.src})`, backgroundSize: '800% 1000%', backgroundPosition: `${(col / 7) * 100}% ${(row / 9) * 100}%`, imageRendering: 'pixelated', cursor: 'pointer' }} />
              );
            })}
          </div>
        ) : <p className="small muted">Chargement des images…</p>}
        <label className="lab-btn" style={{ textAlign: 'center' }}>Ta propre image…<input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => onFile(e.target.files?.[0])} /></label>
        <h3>Perturber l'image</h3>
        <Check label="Retourner horizontalement" checked={flip} onChange={setFlip} />
        <Slider label="Bruit" value={noise} min={0} max={0.5} onChange={setNoise} />
        <Slider label="Luminosité" value={bright} min={-0.5} max={0.5} onChange={setBright} />
        <Btn onClick={runOcclusion} disabled={busy}>{busy ? 'Calcul…' : 'Carte d\'occlusion (ce qui compte)'}</Btn>
        <h3>Couche à mettre en avant</h3>
        <div className="seg">{['toutes', '1', '2', '3', '4', '5', '6'].map((l, i) => <button key={l} aria-pressed={focus === i - 1} onClick={() => setFocus(i - 1)}>{l}</button>)}</div>
        <Readout>
          prédiction : <b>{FR[order[0][1]]}</b> ({fr(order[0][0] * 100, 1)} %)<br />
          calcul : <b>{result ? fr(result.ms, 0) : '—'} ms</b> en JavaScript, 72 730 poids<br />
          précision du modèle en validation : <b>{model ? fr((model.metrics?.val_acc ?? 0) * 100, 1) : '—'} %</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Images : CIFAR-10, jeu de test (A. Krizhevsky, 2009). Le modèle est celui de la solution du mini-projet MP5.</p>
      </Controls>
      <style>{`@media (max-width:600px){.cnn-row{grid-template-columns:1fr !important}}`}</style>
    </div>
  );
}
