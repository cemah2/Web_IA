import { useEffect, useMemo, useRef, useState } from 'react';
import { Btn, Controls, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

type G = { pi: number; m: [number, number]; S: [[number, number], [number, number]] };
function data(seed: number, K: number) {
  const r = rng(seed), out: [number, number][] = [];
  const cs: [number, number, number, number, number][] = [[-1.4, -0.5, 0.5, 0.25, 0.4], [1.2, 0.8, 0.35, 0.6, -0.5], [0.6, -1.3, 0.6, 0.2, 0.1], [-0.6, 1.4, 0.3, 0.3, 0]];
  for (let i = 0; i < 360; i++) {
    const [mx, my, sx, sy, rho] = cs[i % K];
    const z1 = r.n(), z2 = r.n();
    out.push([mx + sx * z1, my + sy * (rho * z1 + Math.sqrt(1 - rho * rho) * z2)]);
  }
  return out;
}
const pdf = (g: G, x: number, y: number) => {
  const [[a, b], [, d]] = g.S, det = a * d - b * b, dx = x - g.m[0], dy = y - g.m[1];
  return Math.exp(-0.5 * (d * dx * dx - 2 * b * dx * dy + a * dy * dy) / det) / (2 * Math.PI * Math.sqrt(det));
};

/** k-means against a gaussian mixture fitted by EM: hard assignments versus responsibilities. */
export default function EMGauss() {
  const pal = usePalette();
  const [K, setK] = useState(3);
  const [seed, setSeed] = useState(5);
  const [algo, setAlgo] = useState<'em' | 'kmeans'>('em');
  const [iter, setIter] = useState(0);
  const X = useMemo(() => data(seed, Math.max(K, 3)), [seed, K]);
  const init = (s: number): G[] => { const r = rng(s + 99); return Array.from({ length: K }, () => { const p = X[Math.floor(r.u() * X.length)]; return { pi: 1 / K, m: [p[0], p[1]], S: [[0.5, 0], [0, 0.5]] }; }); };
  const state = useRef<{ G: G[]; R: number[][]; ll: number[] }>({ G: init(seed), R: [], ll: [] });
  const [, force] = useState(0);
  const reset = (bump = 0) => { state.current = { G: init(seed + bump), R: [], ll: [] }; setIter(0); force((x) => x + 1); };
  useEffect(() => reset(), [K, seed]);
  const step = () => {
    const { G } = state.current;
    // E step
    const R = X.map(([x, y]) => {
      if (algo === 'kmeans') { let b = 0, bd = Infinity; G.forEach((g, k) => { const d = (x - g.m[0]) ** 2 + (y - g.m[1]) ** 2; if (d < bd) { bd = d; b = k; } }); return G.map((_, k) => (k === b ? 1 : 0)); }
      const w = G.map((g) => g.pi * pdf(g, x, y)); const s = w.reduce((a, b) => a + b, 0) || 1e-300; return w.map((v) => v / s);
    });
    // M step
    const NG: G[] = G.map((g, k) => {
      const Nk = R.reduce((s, r) => s + r[k], 0) || 1e-9;
      const m: [number, number] = [R.reduce((s, r, i) => s + r[k] * X[i][0], 0) / Nk, R.reduce((s, r, i) => s + r[k] * X[i][1], 0) / Nk];
      if (algo === 'kmeans') return { pi: Nk / X.length, m, S: [[0.15, 0], [0, 0.15]] as [[number, number], [number, number]] };
      let a = 0, b = 0, d = 0;
      R.forEach((r, i) => { const dx = X[i][0] - m[0], dy = X[i][1] - m[1]; a += r[k] * dx * dx; b += r[k] * dx * dy; d += r[k] * dy * dy; });
      return { pi: Nk / X.length, m, S: [[a / Nk + 1e-3, b / Nk], [b / Nk, d / Nk + 1e-3]] as [[number, number], [number, number]] };
    });
    const ll = X.reduce((s, [x, y]) => s + Math.log(NG.reduce((t, g) => t + g.pi * pdf(g, x, y), 0) + 1e-300), 0) / X.length;
    state.current = { G: NG, R, ll: [...state.current.ll, ll] };
    setIter((i) => i + 1);
  };
  const colors = [pal.blue, pal.orange, pal.aqua, pal.violet];
  const ref = useCanvas((ctx, W, H) => {
    const asp = W / H;
    const pl = new Plot(ctx, W, H, pal, [-3 * asp * 0.8, 3 * asp * 0.8], [-2.6, 2.6], [30, 10, 10, 22]);
    pl.clear(); pl.axes({ grid: false });
    const { G, R } = state.current;
    X.forEach((p, i) => {
      const r = R[i];
      if (!r) { pl.dot(p[0], p[1], pal.ink3, 3); return; }
      // mix colours by responsibility
      let k = 0; r.forEach((v, j) => { if (v > r[k]) k = j; });
      ctx.globalAlpha = 0.35 + 0.65 * r[k]; pl.dot(p[0], p[1], colors[k], 3.4); ctx.globalAlpha = 1;
    });
    G.forEach((g, k) => {
      const [[a, b], [, d]] = g.S, tr = a + d, disc = Math.sqrt(Math.max(0, (a - d) ** 2 / 4 + b * b));
      const l1 = tr / 2 + disc, l2 = Math.max(1e-6, tr / 2 - disc), th = Math.atan2(l1 - a, b || 1e-9);
      for (const s of [1, 2]) {
        ctx.strokeStyle = colors[k]; ctx.lineWidth = s === 1 ? 2.5 : 1.2; ctx.setLineDash(s === 2 ? [5, 4] : []); ctx.beginPath();
        for (let i = 0; i <= 80; i++) {
          const t = (i / 80) * Math.PI * 2, u = s * Math.sqrt(l1) * Math.cos(t), v = s * Math.sqrt(l2) * Math.sin(t);
          const x = g.m[0] + u * Math.cos(th) - v * Math.sin(th), y = g.m[1] + u * Math.sin(th) + v * Math.cos(th);
          if (i) ctx.lineTo(pl.X(x), pl.Y(y)); else ctx.moveTo(pl.X(x), pl.Y(y));
        }
        if (algo === 'em') ctx.stroke();
        ctx.setLineDash([]);
      }
      pl.dot(g.m[0], g.m[1], colors[k], 7, '#fff');
    });
  }, [pal, iter, X, algo]);
  const { G, ll } = state.current;
  return (
    <div className="lab-grid">
      <Stage height={520} overlay={<>itération {iter}</>}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Mélange de gaussiennes ajusté par EM" />
      </Stage>
      <Controls>
        <Seg label="Algorithme" value={algo} options={[['em', 'EM (mélange gaussien)'], ['kmeans', 'k-means']]} onChange={(v) => { setAlgo(v); reset(); }} />
        <Slider label="Nombre de groupes K" value={K} min={2} max={4} step={1} onChange={(v) => setK(Math.round(v))} format={(v) => String(v)} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn primary onClick={step}>Un pas (E puis M)</Btn>
          <Btn onClick={() => { for (let i = 0; i < 10; i++) step(); }}>10 pas</Btn>
          <Btn onClick={() => reset(Math.floor(Math.random() * 1000))}>Autre départ</Btn>
          <Btn onClick={() => setSeed((s) => s + 1)}>Autres données</Btn>
        </div>
        <Readout>
          {algo === 'em' ? <>log-vraisemblance moyenne : <b>{ll.length ? fr(ll[ll.length - 1], 4) : '—'}</b><br />{ll.length > 1 && <>gain du dernier pas : <b>{fr(ll[ll.length - 1] - ll[ll.length - 2], 5)}</b> (jamais négatif)<br /></>}</> : 'k-means : affectation dure au centre le plus proche'}
          poids π : {G.map((g) => fr(g.pi)).join(' ; ')}
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Le pas E calcule les responsabilités r<sub>ik</sub> (l'opacité des points) ; le pas M réestime π, μ et Σ comme des moyennes pondérées. k-means est la limite où les responsabilités valent 0 ou 1.</p>
      </Controls>
    </div>
  );
}
