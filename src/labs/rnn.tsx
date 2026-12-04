import { useMemo, useState } from 'react';
import { Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

/** A recurrent cell hₜ = f(W hₜ₋₁ + U xₜ): what the state remembers, and how the gradient through time decays. */
export default function RNN() {
  const pal = usePalette();
  const [rho, setRho] = useState(0.9);
  const [cell, setCell] = useState<'tanh' | 'lineaire' | 'lstm'>('tanh');
  const [forget, setForget] = useState(0.95);
  const [T, setT] = useState(60);
  const [pulse, setPulse] = useState(5);
  const sim = useMemo(() => {
    const r = rng(3), n = 16;
    // random orthogonal-ish matrix scaled to spectral radius rho (power iteration estimate)
    const W = Array.from({ length: n }, () => Array.from({ length: n }, () => r.n() / Math.sqrt(n)));
    let v = Array.from({ length: n }, () => r.n());
    for (let it = 0; it < 60; it++) { const w = W.map((row) => row.reduce((s, x, j) => s + x * v[j], 0)); const nn = Math.hypot(...w); v = w.map((x) => x / nn); }
    const lam = Math.hypot(...W.map((row) => row.reduce((s, x, j) => s + x * v[j], 0)));
    const Ws = W.map((row) => row.map((x) => (x * rho) / lam));
    const U = Array.from({ length: n }, () => r.n());
    let h = new Array(n).fill(0), c = new Array(n).fill(0);
    const norms: number[] = [], memory: number[] = [], grads: number[] = [];
    const states: number[][] = [];
    for (let t = 0; t < T; t++) {
      const x = t === pulse ? 1 : 0;
      const pre = Ws.map((row, i) => row.reduce((s, w, j) => s + w * h[j], 0) + U[i] * x * 2);
      if (cell === 'lstm') { c = c.map((ci, i) => forget * ci + (1 - forget) * Math.tanh(pre[i] + U[i] * x * 3)); h = c.map((ci) => Math.tanh(ci)); }
      else h = pre.map((z) => (cell === 'tanh' ? Math.tanh(z) : z));
      states.push([...h]);
      norms.push(Math.hypot(...h));
    }
    // memory of the pulse: correlation of the state with the state just after the pulse
    const ref0 = states[Math.min(T - 1, pulse)];
    states.forEach((s, t) => memory.push(t < pulse ? 0 : s.reduce((a, b, i) => a + b * ref0[i], 0) / (Math.hypot(...ref0) * Math.hypot(...s) + 1e-12) * Math.min(1, Math.hypot(...s) / (Math.hypot(...ref0) + 1e-12))));
    // gradient norm ∂h_T/∂h_t ≈ product of Jacobians (W · diag f')
    let g: number[] = Array.from({ length: n }, (_, i) => (i === 0 ? 1 : 0));
    for (let t = T - 1; t >= 0; t--) {
      grads[t] = Math.hypot(...g);
      const hs = states[t];
      const d = cell === 'tanh' ? hs.map((a) => 1 - a * a) : cell === 'lstm' ? hs.map(() => forget) : hs.map(() => 1);
      const gd = g.map((x, i) => x * d[i]);
      g = Array.from({ length: n }, (_, j) => Ws.reduce((s, row, i) => s + row[j] * gd[i], 0) * (cell === 'lstm' ? 0 : 1) + (cell === 'lstm' ? gd[j] : 0));
    }
    return { norms, memory, grads, states };
  }, [rho, cell, forget, T, pulse]);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const h1 = H * 0.42;
    // heatmap of the hidden state over time
    const n = sim.states[0].length, cw = (W - 50) / T, ch = (h1 - 30) / n;
    sim.states.forEach((s, t) => s.forEach((v, i) => {
      const a = Math.max(-1, Math.min(1, v));
      ctx.fillStyle = a >= 0 ? `rgba(235,104,52,${a})` : `rgba(42,120,214,${-a})`;
      ctx.fillRect(40 + t * cw, 20 + i * ch, cw + 0.5, ch + 0.5);
    }));
    ctx.strokeStyle = pal.ink; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(40 + pulse * cw, 14); ctx.lineTo(40 + pulse * cw, h1 - 6); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = pal.ink2; ctx.font = '12px "Atkinson Hyperlegible Next", sans-serif'; ctx.fillText('état caché hₜ (16 neurones) au fil du temps ; l\'entrée est une impulsion', 40, 12);
    ctx.save(); ctx.translate(0, h1);
    const gl = sim.grads.map((v) => Math.log10(Math.max(1e-12, v)));
    const p = new Plot(ctx, W, H - h1, pal, [0, T - 1], [Math.max(-12, Math.min(-2, Math.floor(Math.min(...gl)))), Math.max(1, Math.ceil(Math.max(...gl)))], [40, 12, 14, 24]);
    p.axes({ xlabel: 'pas de temps t', ylabel: 'log₁₀ ‖∂h_T / ∂h_t‖', dx: 0, dy: 0 });
    p.line(gl.map((_, i) => i), gl, pal.orange, 2.5);
    p.line(sim.norms.map((_, i) => i), sim.norms.map((v) => Math.log10(Math.max(1e-12, v))), pal.blue, 1.8, [5, 4]);
    ctx.restore();
  }, [pal, sim]);
  return (
    <div className="lab-grid">
      <Stage height={520}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="État caché d'un réseau récurrent et gradient à travers le temps" />
      </Stage>
      <Controls>
        <Seg label="Cellule" value={cell} options={[['tanh', 'RNN tanh'], ['lineaire', 'RNN linéaire'], ['lstm', 'porte d\'oubli (LSTM)']]} onChange={setCell} />
        <Slider label="Rayon spectral de W" value={rho} min={0.3} max={1.6} onChange={setRho} />
        {cell === 'lstm' && <Slider label="Porte d'oubli f" value={forget} min={0.5} max={1} step={0.005} onChange={setForget} />}
        <Slider label="Longueur de la séquence" value={T} min={20} max={150} step={5} onChange={(v) => setT(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Instant de l'impulsion" value={pulse} min={0} max={T - 5} step={1} onChange={(v) => setPulse(Math.round(v))} format={(v) => String(v)} />
        <Legend items={[[pal.orange, 'gradient remonté jusqu\'à t'], [pal.blue, 'norme de hₜ', 'dash']]} />
        <Readout>
          gradient à t = 0 : <b>{sim.grads[0].toExponential(1).replace('.', ',')}</b><br />
          norme finale de l'état : <b>{fr(sim.norms[T - 1], 3)}</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Remonter k pas multiplie k fois par W (et par f′) : en dessous d'un rayon spectral de 1 le gradient s'évanouit, au-dessus il peut exploser. La porte d'oubli de la LSTM crée un chemin où il se conserve.</p>
      </Controls>
    </div>
  );
}
