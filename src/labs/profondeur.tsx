import { useMemo, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

type Init = 'petite' | 'xavier' | 'he' | 'grande';
/** Signals through depth: activations and gradients layer by layer, for an activation and an initialisation. */
export default function Profondeur() {
  const pal = usePalette();
  const [act, setAct] = useState<'tanh' | 'relu' | 'sigmoid'>('tanh');
  const [init, setInit] = useState<Init>('xavier');
  const [L, setL] = useState(12);
  const [width, setWidth] = useState(128);
  const [seed, setSeed] = useState(1);
  const res = useMemo(() => {
    const r = rng(seed);
    const n = width, B = 24;
    const f = act === 'tanh' ? Math.tanh : act === 'relu' ? (z: number) => Math.max(0, z) : (z: number) => 1 / (1 + Math.exp(-z));
    const df = (z: number, a: number) => (act === 'tanh' ? 1 - a * a : act === 'relu' ? (z > 0 ? 1 : 0) : a * (1 - a));
    const std = init === 'petite' ? 0.01 : init === 'grande' ? 1 : init === 'xavier' ? Math.sqrt(1 / n) : Math.sqrt(2 / n);
    const Ws: Float64Array[] = [];
    let A = Array.from({ length: B }, () => Float64Array.from({ length: n }, () => r.n()));
    const acts: Float64Array[][] = [], zs: Float64Array[][] = [];
    for (let l = 0; l < L; l++) {
      const W = Float64Array.from({ length: n * n }, () => r.n() * std); Ws.push(W);
      const Z = A.map((a) => { const z = new Float64Array(n); for (let j = 0; j < n; j++) { let s = 0; for (let i = 0; i < n; i++) s += a[i] * W[i * n + j]; z[j] = s; } return z; });
      A = Z.map((z) => z.map(f)); zs.push(Z); acts.push(A);
    }
    // backward: start with a unit random gradient at the output
    let G = A.map(() => Float64Array.from({ length: n }, () => r.n()));
    const grads: number[] = [];
    for (let l = L - 1; l >= 0; l--) {
      const dZ = G.map((g, b) => g.map((v, j) => v * df(zs[l][b][j], acts[l][b][j])));
      grads[l] = Math.sqrt(dZ.reduce((s, d) => s + d.reduce((t, v) => t + v * v, 0), 0) / (B * n));
      const W = Ws[l];
      G = dZ.map((d) => { const g = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += W[i * n + j] * d[j]; g[i] = s; } return g; });
    }
    const stats = acts.map((Al) => { let s = 0, s2 = 0, sat = 0, k = 0; for (const a of Al) for (const v of a) { s += v; s2 += v * v; k++; if ((act === 'tanh' && Math.abs(v) > 0.97) || (act === 'sigmoid' && (v > 0.97 || v < 0.03)) || (act === 'relu' && v === 0)) sat++; } const m = s / k; return { std: Math.sqrt(s2 / k - m * m), sat: sat / k, hist: hist(Al) }; });
    return { stats, grads };
    function hist(Al: Float64Array[]) { const bins = new Array(30).fill(0); const lo = act === 'tanh' ? -1 : 0, hi = act === 'relu' ? 3 : 1; for (const a of Al) for (const v of a) { const b = Math.floor(((v - lo) / (hi - lo)) * 30); bins[Math.max(0, Math.min(29, b))]++; } return bins; }
  }, [act, init, L, width, seed]);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const hh = H * 0.55;
    // histograms per layer (ridge plot)
    const k = res.stats.length, colW = (W - 40) / k;
    res.stats.forEach((s, l) => {
      const mx = Math.max(...s.hist) || 1;
      ctx.fillStyle = pal.blue;
      s.hist.forEach((v, b) => { const bh = (v / mx) * (hh - 40); ctx.globalAlpha = 0.8; ctx.fillRect(20 + l * colW + (b / 30) * (colW - 6), hh - 10 - bh, (colW - 6) / 30 + 0.5, bh); });
      ctx.globalAlpha = 1; ctx.fillStyle = pal.ink2; ctx.font = '11px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(l + 1), 20 + l * colW + colW / 2, hh + 4);
    });
    ctx.fillStyle = pal.ink2; ctx.textAlign = 'left'; ctx.fillText('histogramme des activations, couche par couche', 20, 16);
    ctx.save(); ctx.translate(0, hh + 14);
    const g = res.grads.map((v) => Math.log10(Math.max(v, 1e-12)));
    const p = new Plot(ctx, W, H - hh - 14, pal, [0.5, k + 0.5], [Math.min(-6, Math.floor(Math.min(...g))), Math.max(2, Math.ceil(Math.max(...g)))], [44, 12, 16, 24]);
    p.axes({ xlabel: 'couche', ylabel: 'log₁₀ ‖gradient‖', dx: 0, dy: 0 });
    p.line(g.map((_, i) => i + 1), g, pal.orange, 2.5);
    g.forEach((v, i) => p.dot(i + 1, v, pal.orange, 3.5));
    p.line(res.stats.map((_, i) => i + 1), res.stats.map((s) => Math.log10(Math.max(s.std, 1e-12))), pal.blue, 2, [5, 4]);
    ctx.restore();
  }, [pal, res]);
  const g0 = res.grads[0], gL = res.grads[res.grads.length - 1];
  return (
    <div className="lab-grid">
      <Stage height={540}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Activations et gradients à travers les couches" />
      </Stage>
      <Controls>
        <Seg label="Activation" value={act} options={[['tanh', 'tanh'], ['relu', 'ReLU'], ['sigmoid', 'sigmoïde']]} onChange={setAct} />
        <Seg label="Initialisation des poids" value={init} options={[['petite', 'σ = 0,01'], ['xavier', 'Xavier 1/n'], ['he', 'He 2/n'], ['grande', 'σ = 1']]} onChange={setInit} />
        <Slider label="Nombre de couches" value={L} min={2} max={30} step={1} onChange={(v) => setL(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Largeur des couches n" value={width} min={16} max={256} step={16} onChange={(v) => setWidth(Math.round(v))} format={(v) => String(v)} />
        <Btn onClick={() => setSeed((s) => s + 1)}>Nouveaux poids</Btn>
        <Legend items={[[pal.orange, 'norme du gradient'], [pal.blue, 'écart-type des activations', 'dash']]} />
        <Readout>
          gradient couche 1 / couche {L} : <b>{(g0 / gL).toExponential(1).replace('.', ',')}</b><br />
          activations saturées (ou nulles) en dernière couche : <b>{fr(res.stats[res.stats.length - 1].sat * 100, 1)} %</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>La variance d'un produit : Var(z) = n σ² Var(a). Xavier (σ² = 1/n) la conserve pour tanh ; He (2/n) compense la moitié des ReLU éteintes.</p>
      </Controls>
    </div>
  );
}
