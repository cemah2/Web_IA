import { useMemo, useState } from 'react';
import { Btn, Controls, Legend, Readout, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

const truth = (x: number) => Math.sin(2.2 * x) + 0.3 * x;
/** Least-squares polynomial of degree d (ridge λ), solved by normal equations with Gaussian elimination. */
function fitPoly(xs: number[], ys: number[], d: number, lam: number) {
  const n = d + 1, A = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (let i = 0; i < xs.length; i++) {
    const pw = Array.from({ length: n }, (_, k) => xs[i] ** k);
    for (let a = 0; a < n; a++) { for (let b = 0; b < n; b++) A[a][b] += pw[a] * pw[b]; A[a][n] += pw[a] * ys[i]; }
  }
  for (let a = 1; a < n; a++) A[a][a] += lam * xs.length;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const piv = A[c][c] || 1e-12;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / piv; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  const w = Array.from({ length: n }, (_, k) => A[k][n] / (A[k][k] || 1e-12));
  return (x: number) => w.reduce((s, c, k) => s + c * x ** k, 0);
}

/** Overfitting: training error keeps falling with the degree; validation error is a U. */
export default function Surapprentissage() {
  const pal = usePalette();
  const [deg, setDeg] = useState(3);
  const [n, setN] = useState(16);
  const [noise, setNoise] = useState(0.3);
  const [lam, setLam] = useState(0);
  const [seed, setSeed] = useState(4);
  const { xt, yt, xv, yv } = useMemo(() => {
    const r = rng(seed);
    const mk = (m: number) => { const xs = Array.from({ length: m }, () => r.u() * 2 - 1); return { xs, ys: xs.map((x) => truth(x) + noise * r.n()) }; };
    const a = mk(n), b = mk(80);
    return { xt: a.xs, yt: a.ys, xv: b.xs, yv: b.ys };
  }, [n, noise, seed]);
  const mse = (f: (x: number) => number, xs: number[], ys: number[]) => xs.reduce((s, x, i) => s + (f(x) - ys[i]) ** 2, 0) / xs.length;
  const curves = useMemo(() => Array.from({ length: 16 }, (_, d) => { const f = fitPoly(xt, yt, d, lam); return { d, tr: mse(f, xt, yt), va: mse(f, xv, yv) }; }), [xt, yt, xv, yv, lam]);
  const f = useMemo(() => fitPoly(xt, yt, deg, lam), [xt, yt, deg, lam]);
  const ref = useCanvas((ctx, W, H) => {
    const w1 = W * 0.58;
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const pl = new Plot(ctx, w1, H, pal, [-1.05, 1.05], [-2.2, 2.2], [34, 10, 12, 24]);
    pl.axes({ xlabel: 'x', ylabel: 'y' });
    pl.fn(truth, pal.aqua, 2, [6, 4]);
    xv.forEach((x, i) => pl.dot(x, yv[i], pal.ink3, 2.5));
    pl.fn(f, pal.orange, 3);
    xt.forEach((x, i) => pl.dot(x, yt[i], pal.blue, 5, '#fff'));
    ctx.save(); ctx.translate(w1, 0);
    const ymax = Math.max(0.5, Math.min(3, Math.max(...curves.map((c) => c.va)) * 1.05));
    const p2 = new Plot(ctx, W - w1, H, pal, [0, 15], [0, ymax], [40, 12, 12, 24]);
    p2.axes({ xlabel: 'degré', ylabel: 'erreur (MSE)' });
    p2.line(curves.map((c) => c.d), curves.map((c) => c.tr), pal.blue, 2.5);
    p2.line(curves.map((c) => c.d), curves.map((c) => Math.min(c.va, ymax * 1.2)), pal.orange, 2.5, [6, 4]);
    p2.hline(noise * noise, pal.ink3, 1, [2, 3]);
    p2.vline(deg, pal.ink, 1.2);
    ctx.restore();
  }, [pal, f, curves, deg]);
  const cur = curves[deg];
  useChallenge('ridge', deg === 15 && lam > 0 && cur.va < 0.15);
  const best = curves.reduce((a, b) => (b.va < a.va ? b : a));
  return (
    <div className="lab-grid">
      <Stage height={480}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Ajustement polynomial et courbes d'erreur" />
      </Stage>
      <Controls>
        <Slider label="Degré du polynôme" value={deg} min={0} max={15} step={1} onChange={(v) => setDeg(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Points d'entraînement" value={n} min={5} max={100} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Bruit σ" value={noise} min={0} max={1} onChange={setNoise} />
        <Slider label="Régularisation ridge λ" value={Math.log10(lam + 1e-7)} min={-7} max={0} step={0.1} onChange={(v) => setLam(v <= -6.9 ? 0 : 10 ** v)} format={() => (lam === 0 ? '0' : lam.toExponential(0).replace('.', ','))} />
        <Btn onClick={() => setSeed((s) => s + 1)}>Nouvel échantillon</Btn>
        <Legend items={[[pal.aqua, 'vraie fonction', 'dash'], [pal.orange, 'modèle'], [pal.blue, 'erreur entraînement'], [pal.orange, 'erreur validation', 'dash'], [pal.ink3, 'bruit σ² (plancher)', 'dash']]} />
        <Readout>
          degré {deg} : entraînement <b>{fr(cur.tr, 3)}</b>, validation <b>{fr(cur.va, 3)}</b><br />
          meilleur degré en validation : <b>{best.d}</b> ({fr(best.va, 3)})
        </Readout>
      </Controls>
    </div>
  );
}
