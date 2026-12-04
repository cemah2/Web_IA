import { useState } from 'react';
import { Controls, Legend, Readout, Select, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

type F = { name: string; f: (x: number) => number; d: (k: number, a: number) => number; range: [number, number]; y: [number, number] };
const fact = (k: number) => (k <= 1 ? 1 : k * fact(k - 1));
const FUNCS: Record<string, F> = {
  exp: { name: 'eˣ', f: Math.exp, d: (_k, a) => Math.exp(a), range: [-4, 4], y: [-2, 12] },
  sin: { name: 'sin x', f: Math.sin, d: (k, a) => [Math.sin, Math.cos, (x: number) => -Math.sin(x), (x: number) => -Math.cos(x)][k % 4](a), range: [-8, 8], y: [-2.5, 2.5] },
  log: { name: 'ln(1 + x)', f: (x) => (x > -1 ? Math.log(1 + x) : NaN), d: (k, a) => (k === 0 ? Math.log(1 + a) : ((-1) ** (k - 1) * fact(k - 1)) / (1 + a) ** k), range: [-1.5, 4], y: [-3, 2.5] },
  sig: {
    name: 'sigmoïde σ(x)', f: (x) => 1 / (1 + Math.exp(-x)), range: [-8, 8], y: [-0.5, 1.5],
    d: (k, a) => { // numerical derivatives by finite differences of the analytic first derivative
      const s = (x: number) => 1 / (1 + Math.exp(-x));
      const ds: ((x: number) => number)[] = [s, (x) => s(x) * (1 - s(x))];
      for (let i = 2; i <= k; i++) { const prev = ds[i - 1]; ds.push((x) => (prev(x + 1e-3) - prev(x - 1e-3)) / 2e-3); }
      return ds[k](a);
    },
  },
  racine: { name: '√(1 + x)', f: (x) => (x >= -1 ? Math.sqrt(1 + x) : NaN), d: (k, a) => { let c = 1; for (let i = 0; i < k; i++) c *= 0.5 - i; return c * (1 + a) ** (0.5 - k); }, range: [-1.2, 5], y: [-0.5, 3] },
};

/** Taylor polynomials: the degree-n polynomial that matches f and its first n derivatives at a. */
export default function Taylor() {
  const pal = usePalette();
  const [fk, setFk] = useState('sin');
  const [n, setN] = useState(3);
  const [a, setA] = useState(0);
  const [x, setX] = useState(1.5);
  const F = FUNCS[fk];
  const coefs = Array.from({ length: n + 1 }, (_, k) => F.d(k, a) / fact(k));
  const P = (xx: number) => coefs.reduce((s, c, k) => s + c * (xx - a) ** k, 0);
  const ref = useCanvas((ctx, W, H) => {
    const pl = new Plot(ctx, W, H, pal, F.range, F.y);
    pl.clear(); pl.axes({ xlabel: 'x' });
    for (let k = 0; k < n; k++) {
      const ck = Array.from({ length: k + 1 }, (_, j) => F.d(j, a) / fact(j));
      pl.fn((xx) => ck.reduce((s, c, j) => s + c * (xx - a) ** j, 0), pal.rule2, 1.2);
    }
    pl.fn(F.f, pal.blue, 3);
    pl.fn(P, pal.orange, 2.5, [6, 4]);
    pl.vline(a, pal.ink3, 1, [3, 3]);
    pl.dot(a, F.f(a), pal.ink, 5);
    pl.vline(x, pal.aqua, 1.5);
    pl.dot(x, F.f(x), pal.blue, 5); pl.dot(x, P(x), pal.orange, 5);
  }, [pal, fk, n, a, x]);
  const err = Math.abs(F.f(x) - P(x));
  return (
    <div className="lab-grid">
      <Stage height={520} overlay={<>f (bleu), polynôme de Taylor de degré {n} en a = {fr(a)} (orange)</>}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Fonction et polynôme de Taylor" />
      </Stage>
      <Controls>
        <Select label="Fonction" value={fk} options={Object.entries(FUNCS).map(([k, v]) => [k, v.name])} onChange={setFk} />
        <Slider label="Degré n" value={n} min={0} max={14} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Point de développement a" value={a} min={F.range[0] * 0.8} max={F.range[1] * 0.8} onChange={setA} />
        <Slider label="Point de lecture x" value={x} min={F.range[0]} max={F.range[1]} onChange={setX} />
        <Legend items={[[pal.blue, 'f'], [pal.orange, `P${n}`, 'dash'], [pal.rule2, 'degrés inférieurs']]} />
        <Readout>
          f(x) = <b>{fr(F.f(x), 4)}</b>, P{n}(x) = <b>{fr(P(x), 4)}</b><br />
          erreur |f(x) − P{n}(x)| = <b>{err < 1e-4 ? err.toExponential(1).replace('.', ',') : fr(err, 4)}</b><br />
          coefficients f⁽ᵏ⁾(a)/k! : {coefs.slice(0, 6).map((c) => fr(c, 3)).join(' ; ')}{n > 5 ? ' ; …' : ''}
        </Readout>
      </Controls>
    </div>
  );
}
