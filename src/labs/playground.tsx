import { useEffect, useMemo, useRef, useState } from 'react';
import { MLP, type Act, type OptKind } from './mlp';
import { Btn, Check, Controls, Legend, Readout, Seg, Select, Slider, Stage, fr, rng, usePalette, type Palette } from './ui';
import { useChallenge } from './challenge';

type DS = 'lunes' | 'cercles' | 'spirale' | 'xor' | 'nuages';
const FEATS: [string, string, (x: number, y: number) => number][] = [
  ['x1', 'x₁', (x) => x], ['x2', 'x₂', (_x, y) => y], ['x1x1', 'x₁²', (x) => x * x], ['x2x2', 'x₂²', (_x, y) => y * y],
  ['x1x2', 'x₁x₂', (x, y) => x * y], ['sin1', 'sin x₁', (x) => Math.sin(2 * x)], ['sin2', 'sin x₂', (_x, y) => Math.sin(2 * y)],
];

function makeData(ds: DS, n: number, noise: number, seed: number) {
  const r = rng(seed);
  const pts: { x: number; y: number; c: number }[] = [];
  for (let i = 0; i < n; i++) {
    const c = i % 2;
    let x = 0, y = 0;
    if (ds === 'lunes') {
      const t = r.u() * Math.PI;
      x = c ? 1 - Math.cos(t) : Math.cos(t); y = c ? 0.5 - Math.sin(t) : Math.sin(t);
      x = (x - 0.5) * 1.1; y = (y - 0.25) * 1.1;
    } else if (ds === 'cercles') {
      const a = r.u() * 2 * Math.PI, rad = c ? r.u() * 0.45 : 0.75 + r.u() * 0.4;
      x = rad * Math.cos(a); y = rad * Math.sin(a);
    } else if (ds === 'spirale') {
      const t = (i / n) * 2 * 3.2 + 0.3, s = c ? 1 : -1;
      const rad = 0.12 + (0.95 * (i / n));
      x = s * rad * Math.cos(t * 1.15); y = s * rad * Math.sin(t * 1.15);
    } else if (ds === 'xor') {
      x = r.u() * 2.2 - 1.1; y = r.u() * 2.2 - 1.1;
      if (Math.abs(x) < 0.06) x += 0.12 * Math.sign(x || 1);
      if (Math.abs(y) < 0.06) y += 0.12 * Math.sign(y || 1);
      pts.push({ x: x + noise * r.n() * 0.4, y: y + noise * r.n() * 0.4, c: x * y > 0 ? 1 : 0 });
      continue;
    } else {
      const mx = c ? 0.5 : -0.5;
      x = mx + r.n() * 0.3; y = mx + r.n() * 0.3;
    }
    pts.push({ x: x + noise * r.n() * 0.4, y: y + noise * r.n() * 0.4, c });
  }
  // shuffle
  for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(r.u() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
  return pts;
}

const EXT = 1.5;
function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = ((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t;
  const g = ((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t;
  const bl = (pa & 255) * (1 - t) + (pb & 255) * t;
  return [r, g, bl];
}
function toHex(c: string) { return c.startsWith('#') && c.length === 7 ? c : '#888888'; }

function paintField(ctx: CanvasRenderingContext2D, W: number, H: number, f: (x: number, y: number) => number, pal: Palette, res = 56, signed = false) {
  const img = ctx.createImageData(res, res);
  const lo = toHex(pal.blue), hi = toHex(pal.orange), mid = pal.dark ? '#20294f' : '#f4f6fa';
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const x = -EXT + (2 * EXT * (i + 0.5)) / res, y = EXT - (2 * EXT * (j + 0.5)) / res;
    let v = f(x, y);
    if (signed) v = 0.5 + 0.5 * Math.tanh(v);
    const c = v < 0.5 ? mix(lo, mid, v * 2) : mix(mid, hi, (v - 0.5) * 2);
    const k = (j * res + i) * 4;
    img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
  }
  const tmp = document.createElement('canvas');
  tmp.width = res; tmp.height = res;
  tmp.getContext('2d')!.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tmp, 0, 0, W, H);
}

export default function Playground() {
  const pal = usePalette();
  const [ds, setDs] = useState<DS>('spirale');
  const [noise, setNoise] = useState(0.1);
  const [nPts, setNPts] = useState(400);
  const [valFrac, setValFrac] = useState(0.3);
  const [feats, setFeats] = useState<Record<string, boolean>>({ x1: true, x2: true });
  const [layers, setLayers] = useState<number[]>([8, 8]);
  const [act, setAct] = useState<Act>('tanh');
  const [opt, setOpt] = useState<OptKind>('adam');
  const [lr, setLr] = useState(0.03);
  const [l2, setL2] = useState(0);
  const [batch, setBatch] = useState(16);
  const [running, setRunning] = useState(false);
  const [seed, setSeed] = useState(1);
  const [epoch, setEpoch] = useState(0);
  const hist = useRef<{ tr: number; va: number }[]>([]);
  const [stats, setStats] = useState({ tr: 0, va: 0, accTr: 0, accVa: 0 });

  const data = useMemo(() => makeData(ds, nPts, noise, 11), [ds, nPts, noise]);
  const nVal = Math.round(data.length * valFrac);
  const featList = FEATS.filter(([k]) => feats[k]);
  useChallenge('spirale', ds === 'spirale' && stats.accVa >= 0.95);
  useChallenge('sans-couche', ds === 'cercles' && layers.length === 0 && stats.accVa >= 0.95);
  const enc = (x: number, y: number) => featList.map(([, , f]) => f(x, y));
  const train = useMemo(() => data.slice(nVal), [data, nVal]);
  const val = useMemo(() => data.slice(0, nVal), [data, nVal]);
  const Xtr = useMemo(() => train.map((p) => enc(p.x, p.y)), [train, feats]);
  const Xva = useMemo(() => val.map((p) => enc(p.x, p.y)), [val, feats]);
  const ytr = train.map((p) => p.c), yva = val.map((p) => p.c);

  const net = useRef<MLP>(null as any);
  const build = () => {
    net.current = new MLP([Math.max(1, featList.length), ...layers, 1], act, seed);
    hist.current = []; setEpoch(0);
    const a = net.current.loss(Xtr, ytr), b = Xva.length ? net.current.loss(Xva, yva) : a;
    setStats({ tr: a.loss, va: b.loss, accTr: a.acc, accVa: b.acc });
  };
  useEffect(build, [ds, nPts, noise, valFrac, JSON.stringify(feats), JSON.stringify(layers), act, seed]);

  const main = useRef<HTMLCanvasElement>(null);
  const chart = useRef<HTMLCanvasElement>(null);
  const diag = useRef<HTMLCanvasElement>(null);

  const drawAll = () => {
    const n = net.current;
    if (!n) return;
    // main field
    const c = main.current;
    if (c) {
      const r = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      c.width = r.width * dpr; c.height = r.height * dpr;
      const ctx = c.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = r.width, H = r.height;
      paintField(ctx, W, H, (x, y) => n.predict(enc(x, y)), pal, 72);
      const toPx = (x: number, y: number) => [((x + EXT) / (2 * EXT)) * W, ((EXT - y) / (2 * EXT)) * H];
      const cols = [pal.blue, pal.orange];
      for (const [set, hollow] of [[train, false], [val, true]] as const) for (const p of set) {
        const [px, py] = toPx(p.x, p.y);
        ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2);
        if (hollow) { ctx.lineWidth = 2; ctx.strokeStyle = cols[p.c]; ctx.stroke(); }
        else { ctx.fillStyle = cols[p.c]; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = pal.dark ? '#0b1027' : '#ffffff'; ctx.stroke(); }
      }
    }
    // loss chart
    const ch = chart.current;
    if (ch) {
      const r = ch.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      ch.width = r.width * dpr; ch.height = r.height * dpr;
      const ctx = ch.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = r.width, H = r.height, h = hist.current;
      ctx.fillStyle = pal.paper; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = pal.rule; ctx.beginPath(); ctx.moveTo(0, H - 1); ctx.lineTo(W, H - 1); ctx.stroke();
      if (h.length > 1) {
        const mx = Math.max(0.75, ...h.map((d) => Math.max(d.tr, d.va)));
        for (const [k, col, dash] of [['tr', pal.blue, []], ['va', pal.orange, [5, 4]]] as const) {
          ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash([...dash]); ctx.beginPath();
          h.forEach((d, i) => { const x = (i / (h.length - 1)) * W, y = H - 4 - ((d as any)[k] / mx) * (H - 10); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
          ctx.stroke(); ctx.setLineDash([]);
        }
      }
    }
    // network diagram with neuron heatmaps
    const dg = diag.current;
    if (dg) {
      const r = dg.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      dg.width = r.width * dpr; dg.height = r.height * dpr;
      const ctx = dg.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = r.width, H = r.height;
      ctx.fillStyle = pal.paper; ctx.fillRect(0, 0, W, H);
      const sizes = n.sizes;
      const cols = sizes.length;
      const box = Math.min(30, (H - 20) / Math.max(...sizes) - 6);
      const pos = sizes.map((s, l) => Array.from({ length: s }, (_, i) => [16 + ((W - 32 - box) * l) / (cols - 1), (H - s * (box + 6)) / 2 + i * (box + 6)]));
      // edges
      for (let l = 0; l < cols - 1; l++) {
        const nout = sizes[l + 1];
        let mx = 1e-9; for (const w of n.W[l]) mx = Math.max(mx, Math.abs(w));
        for (let i = 0; i < sizes[l]; i++) for (let j = 0; j < nout; j++) {
          const w = n.W[l][i * nout + j];
          ctx.strokeStyle = w > 0 ? pal.blue : pal.orange;
          ctx.globalAlpha = Math.min(0.9, 0.12 + Math.abs(w) / mx * 0.8);
          ctx.lineWidth = 0.5 + 2.5 * Math.abs(w) / mx;
          ctx.beginPath(); ctx.moveTo(pos[l][i][0] + box, pos[l][i][1] + box / 2); ctx.lineTo(pos[l + 1][j][0], pos[l + 1][j][1] + box / 2); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      // neuron maps (input features and hidden units)
      const res = 16;
      const grid: number[][][] = [];
      for (let jj = 0; jj < res; jj++) for (let ii = 0; ii < res; ii++) {
        const x = -EXT + (2 * EXT * (ii + 0.5)) / res, y = EXT - (2 * EXT * (jj + 0.5)) / res;
        grid.push(n.forward(enc(x, y)).A.map((a) => Array.from(a)));
      }
      for (let l = 0; l < cols; l++) for (let i = 0; i < sizes[l]; i++) {
        const [px, py] = pos[l][i];
        const img = ctx.createImageData(res, res);
        const vals = grid.map((g) => g[l][i]);
        const isOut = l === cols - 1;
        for (let k = 0; k < vals.length; k++) {
          const v = isOut ? vals[k] : 0.5 + 0.5 * Math.tanh(l === 0 ? vals[k] * 1.5 : vals[k]);
          const c = v < 0.5 ? mix(toHex(pal.blue), pal.dark ? '#20294f' : '#f4f6fa', v * 2) : mix(pal.dark ? '#20294f' : '#f4f6fa', toHex(pal.orange), (v - 0.5) * 2);
          img.data[k * 4] = c[0]; img.data[k * 4 + 1] = c[1]; img.data[k * 4 + 2] = c[2]; img.data[k * 4 + 3] = 255;
        }
        const tmp = document.createElement('canvas'); tmp.width = res; tmp.height = res; tmp.getContext('2d')!.putImageData(img, 0, 0);
        ctx.drawImage(tmp, px, py, box, box);
        ctx.strokeStyle = pal.rule2; ctx.lineWidth = 1; ctx.strokeRect(px, py, box, box);
        if (l === 0) { ctx.fillStyle = pal.ink2; ctx.font = '11px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'right'; ctx.fillText(featList[i]?.[1] ?? '', px - 3, py + box / 2 + 4); }
      }
    }
  };

  useEffect(() => { drawAll(); }, [pal, stats, data, feats]);

  useEffect(() => {
    if (!running) return;
    let raf = 0, alive = true;
    const loop = () => {
      if (!alive) return;
      const n = net.current;
      const t0 = performance.now();
      let ep = 0;
      while (performance.now() - t0 < 14) {
        const idx = Array.from({ length: Xtr.length }, (_, i) => i).sort(() => Math.random() - 0.5);
        for (let s = 0; s < idx.length; s += batch) {
          const bi = idx.slice(s, s + batch);
          n.step(bi.map((i) => Xtr[i]), bi.map((i) => ytr[i]), { kind: opt, lr, l2 });
        }
        ep++;
        if (ep > 3) break;
      }
      const a = n.loss(Xtr, ytr), b = Xva.length ? n.loss(Xva, yva) : a;
      if (!Number.isFinite(a.loss)) { setRunning(false); }
      hist.current.push({ tr: a.loss, va: b.loss });
      if (hist.current.length > 400) hist.current = hist.current.filter((_, i) => i % 2 === 0);
      setEpoch((e) => e + ep);
      setStats({ tr: a.loss, va: b.loss, accTr: a.acc, accVa: b.acc });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [running, opt, lr, l2, batch, Xtr, Xva]);

  const setLayer = (i: number, v: number) => setLayers((L) => L.map((x, j) => (j === i ? v : x)));
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 1fr)', gap: '.8rem' }} className="pg-top">
          <Stage height={420} overlay={<>époque {epoch}</>} hint="pleins : entraînement · creux : validation">
            <canvas ref={main} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Frontière de décision du réseau" />
          </Stage>
          <div className="lab-stage" style={{ height: 420, background: 'var(--paper)' }}>
            <canvas ref={diag} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Le réseau : ce que calcule chaque neurone" />
            <div className="stage-overlay">Ce que voit chaque neurone</div>
          </div>
        </div>
        <div className="lab-stage" style={{ height: 130, minHeight: 0, background: 'var(--paper)' }}>
          <canvas ref={chart} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Courbes de loss" />
          <div className="stage-overlay"><Legend items={[[pal.blue, 'loss d\'entraînement'], [pal.orange, 'loss de validation', 'dash']]} /></div>
        </div>
        <style>{`@media (max-width: 700px){ .pg-top{ grid-template-columns: 1fr !important; } }`}</style>
      </div>
      <Controls>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn primary onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Entraîner'}</Btn>
          <Btn onClick={() => { setRunning(false); build(); setTimeout(drawAll, 0); }}>Réinitialiser</Btn>
          <Btn onClick={() => { setSeed((s) => s + 1); }}>Autres poids initiaux</Btn>
        </div>
        <Readout>
          loss : <b>{fr(stats.tr, 3)}</b> (entr.) · <b>{fr(stats.va, 3)}</b> (val.)<br />
          précision : <b>{fr(stats.accTr * 100, 1)} %</b> · <b>{fr(stats.accVa * 100, 1)} %</b><br />
          paramètres : <b>{net.current?.nParams ?? 0}</b>
        </Readout>
        <Select label="Données" value={ds} options={[['spirale', 'Spirale'], ['lunes', 'Lunes'], ['cercles', 'Cercles'], ['xor', 'XOR'], ['nuages', 'Deux nuages']]} onChange={(v) => setDs(v)} />
        <Slider label="Bruit" value={noise} min={0} max={0.6} onChange={setNoise} />
        <Slider label="Part de validation" value={valFrac} min={0} max={0.6} step={0.05} onChange={setValFrac} format={(v) => `${Math.round(v * 100)} %`} />
        <h3>Entrées</h3>
        <div className="seg">{FEATS.map(([k, l]) => <button key={k} aria-pressed={!!feats[k]} onClick={() => setFeats((f) => ({ ...f, [k]: !f[k] }))}>{l}</button>)}</div>
        <h3>Couches cachées</h3>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn onClick={() => setLayers((L) => (L.length < 4 ? [...L, 4] : L))} disabled={layers.length >= 4}>+ couche</Btn>
          <Btn onClick={() => setLayers((L) => L.slice(0, -1))} disabled={layers.length === 0}>− couche</Btn>
        </div>
        {layers.map((s, i) => <Slider key={i} label={`Couche ${i + 1}, neurones`} value={s} min={1} max={10} step={1} onChange={(v) => setLayer(i, Math.round(v))} format={(v) => String(v)} />)}
        <Seg label="Activation" value={act} options={[['relu', 'ReLU'], ['tanh', 'tanh'], ['sigmoid', 'sigmoïde'], ['lineaire', 'linéaire']]} onChange={setAct} />
        <Seg label="Optimiseur" value={opt} options={[['sgd', 'SGD'], ['momentum', 'Momentum'], ['adam', 'Adam']]} onChange={setOpt} />
        <Slider label="Learning rate η" value={Math.log10(lr)} min={-3.5} max={0} step={0.05} onChange={(v) => setLr(10 ** v)} format={() => fr(lr, lr < 0.01 ? 4 : 3)} />
        <Slider label="Taille de batch" value={batch} min={1} max={64} step={1} onChange={(v) => setBatch(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Régularisation L2 λ" value={l2} min={0} max={0.02} step={0.0005} onChange={setL2} format={(v) => fr(v, 4)} />
        <Slider label="Nombre de points" value={nPts} min={60} max={800} step={20} onChange={(v) => setNPts(Math.round(v))} format={(v) => String(v)} />
        <Legend items={[[pal.blue, 'classe 0'], [pal.orange, 'classe 1']]} />
        <p className="small muted" style={{ margin: 0 }}>Dans le schéma, un trait bleu est un poids positif, un trait orange un poids négatif ; son épaisseur suit |w|.</p>
      </Controls>
    </div>
  );
}
