import { useState } from 'react';
import { Controls, Legend, Readout, Seg, Select, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

type F = { label: string; f: (x: number) => number; inv?: (y: number) => number; dom?: [number, number] };
const sig = (x: number) => 1 / (1 + Math.exp(-x));
const FUN: Record<string, F> = {
  carre: { label: 'x²', f: (x) => x * x },
  abs: { label: '|x|', f: Math.abs },
  racine: { label: '√x', f: (x) => (x >= 0 ? Math.sqrt(x) : NaN) },
  inverse: { label: '1/x', f: (x) => (Math.abs(x) < 1e-6 ? NaN : 1 / x) },
  cube: { label: 'x³', f: (x) => x ** 3 },
  relu: { label: 'max(0, x)', f: (x) => Math.max(0, x) },
  sigmoide: { label: 'σ(x)', f: sig },
  sinus: { label: 'sin x', f: Math.sin },
  exp: { label: 'eˣ', f: Math.exp },
};
const INV: Record<string, F> = {
  carre: { label: 'x² sur [0 ; +∞[', f: (x) => (x >= 0 ? x * x : NaN), inv: Math.sqrt, dom: [0, 6] },
  exp: { label: 'eˣ', f: Math.exp, inv: (y) => (y > 0 ? Math.log(y) : NaN), dom: [-6, 6] },
  cube: { label: 'x³', f: (x) => x ** 3, inv: Math.cbrt, dom: [-6, 6] },
  affine: { label: '2x + 1', f: (x) => 2 * x + 1, inv: (y) => (y - 1) / 2, dom: [-6, 6] },
  sigmoide: { label: 'σ(x)', f: sig, inv: (y) => (y > 0 && y < 1 ? Math.log(y / (1 - y)) : NaN), dom: [-6, 6] },
};
const opts = (r: Record<string, F>) => Object.entries(r).map(([k, v]) => [k, v.label] as [string, string]);
const canvasStyle = { width: '100%', height: '100%', display: 'block' } as const;
/** « + 2,0 » or « − 2,0 », for a term after the first one. */
const sgn = (v: number, d = 1) => `${v < 0 ? '−' : '+'} ${fr(Math.abs(v), d)}`;

function Transform() {
  const pal = usePalette();
  const [k, setK] = useState('carre');
  const [a, setA] = useState(1), [b, setB] = useState(1), [c, setC] = useState(0), [d, setD] = useState(0);
  const f = FUN[k].f;
  const g = (x: number) => a * f(b * (x - c)) + d;
  const ref = useCanvas((ctx, W, H) => {
    const asp = (W - 50) / (H - 45);
    const pl = new Plot(ctx, W, H, pal, [-5 * asp, 5 * asp], [-5, 5], [36, 10, 10, 28]);
    pl.clear(); pl.axes({ xlabel: 'x', ylabel: 'y' });
    pl.hline(0, pal.ink3, 1); pl.vline(0, pal.ink3, 1);
    pl.fn(f, pal.ink3, 2, [6, 4], 800);
    pl.fn(g, pal.blue, 3.2, [], 800);
    // follow one point: (1, f(1)) becomes (c + 1/b, a f(1) + d)
    const x1 = 1, y1 = f(1);
    if (Number.isFinite(y1) && Math.abs(b) > 1e-6) {
      const x2 = c + x1 / b, y2 = a * y1 + d;
      pl.dot(x1, y1, pal.ink3, 5);
      pl.dot(x2, y2, pal.orange, 6, '#fff');
      const { ctx: cx } = pl;
      cx.strokeStyle = pal.orange; cx.setLineDash([3, 3]); cx.lineWidth = 1.2;
      cx.beginPath(); cx.moveTo(pl.X(x1), pl.Y(y1)); cx.lineTo(pl.X(x2), pl.Y(y2)); cx.stroke(); cx.setLineDash([]);
    }
  }, [pal, k, a, b, c, d]);
  return (
    <div className="lab-grid">
      <Stage height={470}><canvas ref={ref} style={canvasStyle} aria-label="Une fonction et sa transformée" /></Stage>
      <Controls>
        <Select label="Fonction de départ f" value={k} onChange={setK} options={opts(FUN)} />
        <Slider label="a : étire verticalement (a < 0 : retourne)" value={a} min={-3} max={3} step={0.1} onChange={setA} />
        <Slider label="b : comprime horizontalement" value={b} min={-3} max={3} step={0.1} onChange={setB} />
        <Slider label="c : décale vers la droite" value={c} min={-4} max={4} step={0.1} onChange={setC} />
        <Slider label="d : décale vers le haut" value={d} min={-4} max={4} step={0.1} onChange={setD} />
        <Legend items={[[pal.ink3, `f(x) = ${FUN[k].label}`, 'dash'], [pal.blue, 'g(x) = a · f(b (x − c)) + d'], [pal.orange, 'où va le point (1 ; f(1))']]} />
        <Readout>
          g(x) = <b>{fr(a, 1)} · f({fr(b, 1)} (x {sgn(-c)})) {sgn(d)}</b><br />
          Ce qui agit <b>à l'intérieur</b> de f (b, c) agit sur l'axe des x, et à l'envers : c = 2 décale vers la droite, b = 2 comprime. Ce qui agit <b>à l'extérieur</b> (a, d) agit sur l'axe des y, dans le bon sens.
        </Readout>
      </Controls>
    </div>
  );
}

function Compose() {
  const pal = usePalette();
  const [fk, setF] = useState('carre'), [gk, setG] = useState('sinus');
  const [x0, setX0] = useState(1.2);
  const f = FUN[fk].f, g = FUN[gk].f;
  const ref = useCanvas((ctx, W, H) => {
    const asp = (W - 50) / (H - 45);
    const pl = new Plot(ctx, W, H, pal, [-4 * asp, 4 * asp], [-4, 4], [36, 10, 10, 28]);
    pl.clear(); pl.axes({ xlabel: 'x' });
    pl.hline(0, pal.ink3, 1); pl.vline(0, pal.ink3, 1);
    pl.fn(g, pal.ink3, 1.5, [4, 4], 800);
    pl.fn(f, pal.ink3, 1.5, [1, 3], 800);
    pl.fn((x) => f(g(x)), pal.blue, 3, [], 800);
    pl.fn((x) => g(f(x)), pal.orange, 3, [], 800);
    pl.vline(x0, pal.ink3, 1, [2, 3]);
    const y1 = f(g(x0)), y2 = g(f(x0));
    if (Number.isFinite(y1)) pl.dot(x0, y1, pal.blue, 6, '#fff');
    if (Number.isFinite(y2)) pl.dot(x0, y2, pal.orange, 6, '#fff');
  }, [pal, fk, gk, x0]);
  const v = (n: number) => (Number.isFinite(n) ? fr(n, 3) : 'non défini');
  return (
    <div className="lab-grid">
      <Stage height={470}><canvas ref={ref} style={canvasStyle} aria-label="Composition de deux fonctions dans les deux ordres" /></Stage>
      <Controls>
        <Select label="f" value={fk} onChange={setF} options={opts(FUN)} />
        <Select label="g" value={gk} onChange={setG} options={opts(FUN)} />
        <Slider label="x" value={x0} min={-4} max={4} step={0.05} onChange={setX0} />
        <Legend items={[[pal.blue, 'f ∘ g : g d\'abord, puis f'], [pal.orange, 'g ∘ f : f d\'abord, puis g'], [pal.ink3, 'g seule', 'dash']]} />
        <Readout>
          x = {fr(x0, 2)} → g → {v(g(x0))} → f → <b style={{ color: pal.blue }}>{v(f(g(x0)))}</b><br />
          x = {fr(x0, 2)} → f → {v(f(x0))} → g → <b style={{ color: pal.orange }}>{v(g(f(x0)))}</b><br />
          Un réseau de neurones est une longue composition : couche, activation, couche…
        </Readout>
      </Controls>
    </div>
  );
}

function Inverse() {
  const pal = usePalette();
  const [k, setK] = useState('exp');
  const [x0, setX0] = useState(0.8);
  const F = INV[k];
  const ref = useCanvas((ctx, W, H) => {
    const asp = (W - 50) / (H - 45);
    const pl = new Plot(ctx, W, H, pal, [-4 * asp, 4 * asp], [-4, 4], [36, 10, 10, 28]);
    pl.clear(); pl.axes({ xlabel: 'x' });
    pl.hline(0, pal.ink3, 1); pl.vline(0, pal.ink3, 1);
    pl.fn((x) => x, pal.ink3, 1.2, [5, 4]);
    pl.fn(F.f, pal.blue, 3, [], 800, F.dom);
    pl.fn(F.inv!, pal.orange, 3, [], 800);
    pl.fn((x) => 1 / F.f(x), pal.magenta, 1.5, [2, 4], 800, F.dom);
    const y0 = F.f(x0);
    if (Number.isFinite(y0)) {
      pl.dot(x0, y0, pal.blue, 6, '#fff'); pl.dot(y0, x0, pal.orange, 6, '#fff');
      const c = pl.ctx; c.strokeStyle = pal.ink3; c.setLineDash([3, 3]); c.lineWidth = 1;
      c.beginPath(); c.moveTo(pl.X(x0), pl.Y(y0)); c.lineTo(pl.X(y0), pl.Y(x0)); c.stroke(); c.setLineDash([]);
    }
  }, [pal, k, x0]);
  const y0 = F.f(x0);
  return (
    <div className="lab-grid">
      <Stage height={470}><canvas ref={ref} style={canvasStyle} aria-label="Une fonction, sa réciproque et le miroir y = x" /></Stage>
      <Controls>
        <Select label="f" value={k} onChange={(v) => { setK(v); setX0(v === 'carre' ? 1.5 : 0.8); }} options={opts(INV)} />
        <Slider label="x" value={x0} min={F.dom![0] < 0 ? -3 : 0} max={3} step={0.05} onChange={setX0} />
        <Legend items={[[pal.blue, 'f'], [pal.orange, 'f⁻¹, son reflet dans y = x'], [pal.magenta, '1 / f, à ne pas confondre', 'dash']]} />
        <Readout>
          f({fr(x0, 2)}) = <b>{fr(y0, 3)}</b>, et f⁻¹({fr(y0, 3)}) = <b>{fr(F.inv!(y0), 3)}</b> : on revient au départ.<br />
          {k === 'carre' ? 'Sur ℝ entier, x² n\'a pas de réciproque : 2 et −2 ont la même image. On la restreint à [0 ; +∞[, et √ la défait.' : k === 'sigmoide' ? 'La réciproque de la sigmoïde est le logit, ln(p / (1 − p)).' : k === 'exp' ? 'La réciproque de l\'exponentielle est le logarithme népérien.' : 'Une fonction strictement monotone a toujours une réciproque.'}
        </Readout>
      </Controls>
    </div>
  );
}

function Quadratic() {
  const pal = usePalette();
  const [a, setA] = useState(1), [b, setB] = useState(-2), [c, setC] = useState(-3);
  const al = Math.abs(a) > 1e-9 ? -b / (2 * a) : NaN, be = a * al * al + b * al + c;
  const D = b * b - 4 * a * c;
  useChallenge('double', Math.abs(a) > 1e-9 && Math.abs(D) < 1e-9);
  const roots = Math.abs(a) < 1e-9 ? (Math.abs(b) > 1e-9 ? [-c / b] : []) : D > 1e-12 ? [(-b - Math.sqrt(D)) / (2 * a), (-b + Math.sqrt(D)) / (2 * a)].sort((x, y) => x - y) : Math.abs(D) <= 1e-12 ? [al] : [];
  const ref = useCanvas((ctx, W, H) => {
    const asp = (W - 50) / (H - 45);
    const pl = new Plot(ctx, W, H, pal, [-6 * asp, 6 * asp], [-6, 6], [36, 10, 10, 28]);
    pl.clear(); pl.axes({ xlabel: 'x', ylabel: 'y' });
    pl.hline(0, pal.ink3, 1); pl.vline(0, pal.ink3, 1);
    if (Number.isFinite(al)) { pl.vline(al, pal.aqua, 1.2, [4, 4]); }
    pl.fn((x) => a * x * x + b * x + c, pal.blue, 3.2, [], 600);
    if (Number.isFinite(al)) pl.dot(al, be, pal.aqua, 6, '#fff');
    roots.forEach((r) => pl.dot(r, 0, pal.orange, 6, '#fff'));
  }, [pal, a, b, c]);
  return (
    <div className="lab-grid">
      <Stage height={470}><canvas ref={ref} style={canvasStyle} aria-label="Parabole, sommet et racines" /></Stage>
      <Controls>
        <Slider label="a" value={a} min={-3} max={3} step={0.1} onChange={setA} />
        <Slider label="b" value={b} min={-6} max={6} step={0.1} onChange={setB} />
        <Slider label="c" value={c} min={-6} max={6} step={0.1} onChange={setC} />
        <Legend items={[[pal.aqua, 'sommet (α ; β) et axe de symétrie'], [pal.orange, 'racines']]} />
        <Readout>
          f(x) = {fr(a, 1)} x² {sgn(b)} x {sgn(c)}<br />
          {Number.isFinite(al) ? <>forme canonique : <b>{fr(a, 1)} (x {sgn(-al, 2)})² {sgn(be, 2)}</b><br />sommet : un <b>{a > 0 ? 'minimum' : 'maximum'}</b> {fr(be, 2)}, atteint en x = {fr(al, 2)}<br /></> : <>a = 0 : ce n'est plus une parabole mais une droite.<br /></>}
          Δ = b² − 4ac = <b>{fr(D, 2)}</b> : {roots.length === 2 ? `deux racines, ${fr(roots[0], 3)} et ${fr(roots[1], 3)}` : roots.length === 1 ? `une racine ${Math.abs(a) > 1e-9 ? 'double' : ''}, ${fr(roots[0], 3)}` : 'aucune racine réelle'}
        </Readout>
      </Controls>
    </div>
  );
}

/** Functions: transformations, composition, inverse, and the quadratic. */
export default function Fonctions() {
  const [tab, setTab] = useState<'t' | 'c' | 'i' | 'q'>('t');
  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <Seg value={tab} onChange={setTab} options={[['t', 'Transformer'], ['c', 'Composer'], ['i', 'Réciproque'], ['q', 'Second degré']]} />
      {tab === 't' ? <Transform /> : tab === 'c' ? <Compose /> : tab === 'i' ? <Inverse /> : <Quadratic />}
    </div>
  );
}
