import { useMemo, useState } from 'react';
import { Btn, Check, Controls, Legend, Readout, Seg, Select, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

type Rec = { label: string; f: (u: number, a: number, b: number) => number; range: [number, number]; u0: number; a?: [number, number, number, string]; b?: [number, number, number, string] };
const RECS: Record<string, Rec> = {
  affine: { label: 'uₙ₊₁ = a uₙ + b', f: (u, a, b) => a * u + b, range: [-4, 6], u0: 4.5, a: [-1.3, 1.3, 0.5, 'a'], b: [-2, 2, 1, 'b'] },
  logistique: { label: 'uₙ₊₁ = r uₙ (1 − uₙ)', f: (u, r) => r * u * (1 - u), range: [0, 1], u0: 0.1, a: [0, 4, 2.8, 'r'] },
  cos: { label: 'uₙ₊₁ = cos uₙ', f: (u) => Math.cos(u), range: [-0.2, 1.6], u0: 1.5 },
  racine: { label: 'uₙ₊₁ = √(2 + uₙ)', f: (u) => Math.sqrt(2 + u), range: [-0.5, 3], u0: 0 },
  newton: { label: 'uₙ₊₁ = (uₙ + 2 / uₙ) / 2 (Newton, √2)', f: (u) => (u + 2 / u) / 2, range: [0.3, 4], u0: 3.5 },
};

function Cobweb() {
  const pal = usePalette();
  const [k, setK] = useState('affine');
  const R = RECS[k];
  const [a, setA] = useState(R.a?.[2] ?? 0), [b, setB] = useState(R.b?.[2] ?? 0);
  const [u0, setU0] = useState(R.u0);
  const [n, setN] = useState(20);
  const [lgEps, setLgEps] = useState(-2);
  const eps = 10 ** lgEps;
  const choose = (v: string) => { const r = RECS[v]; setK(v); setA(r.a?.[2] ?? 0); setB(r.b?.[2] ?? 0); setU0(r.u0); };
  const seq = useMemo(() => {
    const out = [u0];
    for (let i = 0; i < 3000; i++) { const v = R.f(out[i], a, b); out.push(Number.isFinite(v) && Math.abs(v) < 1e9 ? v : NaN); if (!Number.isFinite(v)) break; }
    return out;
  }, [k, a, b, u0]);
  const last = seq[seq.length - 1];
  const conv = seq.length > 2900 && Number.isFinite(last) && Math.abs(last - seq[seq.length - 2]) < 1e-10 ? last : NaN;
  let N = -1;
  if (Number.isFinite(conv)) { N = 0; for (let i = seq.length - 1; i >= 0; i--) if (!(Math.abs(seq[i] - conv) < eps)) { N = i + 1; break; } }
  const tail = seq.slice(-4);
  useChallenge('cycle2', k === 'logistique' && seq.length > 2900 && Math.abs(tail[3] - tail[1]) < 1e-6 && Math.abs(tail[3] - tail[2]) > 1e-3);
  useChallenge('lent', k === 'affine' && eps <= 1.01e-6 && N > 100);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const wide = W > 640;
    const w1 = wide ? W * 0.5 : W, h1 = wide ? H : H * 0.55;
    const [lo, hi] = R.range;
    const pl = new Plot(ctx, w1, h1, pal, [lo, hi], [lo, hi], [40, 10, 12, 28]);
    pl.axes({ xlabel: 'uₙ', ylabel: 'uₙ₊₁' });
    pl.fn((x) => x, pal.ink3, 1.2, [5, 4]);
    pl.fn((x) => R.f(x, a, b), pal.blue, 3);
    const c = pl.ctx;
    c.strokeStyle = pal.orange; c.lineWidth = 1.6; c.beginPath();
    c.moveTo(pl.X(seq[0]), pl.Y(lo));
    for (let i = 0; i < Math.min(n, seq.length - 1); i++) {
      const x = seq[i], y = seq[i + 1];
      if (!Number.isFinite(y)) break;
      c.lineTo(pl.X(x), pl.Y(y)); c.lineTo(pl.X(y), pl.Y(y));
    }
    c.stroke();
    pl.dot(seq[0], lo, pal.orange, 5);
    if (Number.isFinite(conv)) pl.dot(conv, conv, pal.magenta, 6, '#fff');
    ctx.save();
    if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const W2 = wide ? W - w1 : W, H2 = wide ? H : H - h1;
    const shown = seq.slice(0, n + 1).filter(Number.isFinite);
    const ymin = Math.min(...shown, Number.isFinite(conv) ? conv - eps : Infinity), ymax = Math.max(...shown, Number.isFinite(conv) ? conv + eps : -Infinity);
    const pad = (ymax - ymin) * 0.08 + 1e-3;
    const p2 = new Plot(ctx, W2, H2, pal, [-0.5, n + 0.5], [ymin - pad, ymax + pad], [46, 12, 12, 28]);
    p2.axes({ xlabel: 'n', ylabel: 'uₙ' });
    if (Number.isFinite(conv)) {
      const cc = p2.ctx; cc.fillStyle = pal.magenta; cc.globalAlpha = 0.14;
      cc.fillRect(p2.X(-0.5), p2.Y(conv + eps), p2.X(n + 0.5) - p2.X(-0.5), p2.Y(conv - eps) - p2.Y(conv + eps)); cc.globalAlpha = 1;
      p2.hline(conv, pal.magenta, 1.2, [4, 3]);
      if (N >= 0 && N <= n) p2.vline(N, pal.magenta, 1.5);
    }
    p2.line(shown.map((_, i) => i), shown, pal.blue, 1.2);
    shown.forEach((v, i) => p2.dot(i, v, Number.isFinite(conv) && i >= N && N >= 0 ? pal.magenta : pal.blue, 3.5));
    ctx.restore();
  }, [pal, seq, n, conv, eps, N, k, a, b]);
  return (
    <div className="lab-grid">
      <Stage height={460}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Diagramme en toile d'araignée et termes de la suite" />
      </Stage>
      <Controls>
        <Select label="Suite" value={k} onChange={choose} options={Object.entries(RECS).map(([v, r]) => [v, r.label] as [string, string])} />
        {R.a && <Slider label={R.a[3]} value={a} min={R.a[0]} max={R.a[1]} step={0.01} onChange={setA} />}
        {R.b && <Slider label={R.b[3]} value={b} min={R.b[0]} max={R.b[1]} step={0.01} onChange={setB} />}
        <Slider label="premier terme u₀" value={u0} min={R.range[0]} max={R.range[1]} step={0.01} onChange={setU0} />
        <Slider label="termes affichés" value={n} min={3} max={80} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Slider label="écart ε" value={lgEps} min={-6} max={0} step={0.1} onChange={setLgEps} format={() => fr(eps, eps < 0.01 ? 6 : 3)} />
        <Legend items={[[pal.blue, 'f'], [pal.ink3, 'y = x', 'dash'], [pal.orange, 'la toile'], [pal.magenta, 'limite et bande ± ε']]} />
        <Readout>
          u₀ = {fr(u0, 3)}, u₁ = {fr(seq[1], 4)}, u₂ = {fr(seq[2], 4)}, u₃ = {fr(seq[3], 4)}…<br />
          {Number.isFinite(conv) ? <>limite ℓ ≈ <b>{fr(conv, 6)}</b> ; tous les termes sont à moins de ε de ℓ à partir du rang <b>N = {N}</b>.</> : <b>pas de limite repérée : la suite diverge, oscille ou est chaotique.</b>}
          {k === 'affine' && Math.abs(a - 1) < 0.005 && <><br />a = 1 : suite arithmétique de raison {fr(b, 2)}.</>}
          {k === 'affine' && Math.abs(b) < 0.005 && <><br />b = 0 : suite géométrique de raison {fr(a, 2)}.</>}
        </Readout>
      </Controls>
    </div>
  );
}

function Moving() {
  const pal = usePalette();
  const [kWin, setKWin] = useState(10);
  const [beta, setBeta] = useState(0.9);
  const [corr, setCorr] = useState(true);
  const [seed, setSeed] = useState(2);
  const T = 120;
  const x = useMemo(() => { const r = rng(seed); return Array.from({ length: T }, (_, t) => 2 + Math.sin(t / 14) + (t > 70 ? 1.5 : 0) + 0.6 * r.n()); }, [seed]);
  const ma = x.map((_, t) => (t + 1 < kWin ? NaN : x.slice(t + 1 - kWin, t + 1).reduce((s, v) => s + v, 0) / kWin));
  const ema: number[] = []; let v = 0;
  x.forEach((xt, t) => { v = beta * v + (1 - beta) * xt; ema.push(corr ? v / (1 - beta ** (t + 1)) : v); });
  const ref = useCanvas((ctx, W, H) => {
    const pl = new Plot(ctx, W, H, pal, [0, T - 1], [-0.5, 6], [36, 12, 12, 28]);
    pl.clear(); pl.axes({ xlabel: 't', ylabel: 'valeur' });
    x.forEach((xv, t) => pl.dot(t, xv, pal.ink3, 2.2));
    pl.line(x.map((_, t) => t), ma, pal.blue, 2.5);
    pl.line(x.map((_, t) => t), ema, pal.orange, 2.5);
  }, [pal, x, kWin, beta, corr]);
  return (
    <div className="lab-grid">
      <Stage height={440}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Signal bruité, moyenne mobile et moyenne exponentielle" /></Stage>
      <Controls>
        <Slider label="moyenne mobile : k valeurs" value={kWin} min={1} max={40} step={1} onChange={(v) => setKWin(Math.round(v))} format={(v) => String(v)} />
        <Slider label="moyenne exponentielle : β" value={beta} min={0} max={0.99} step={0.01} onChange={setBeta} />
        <Check label="corriger le biais du départ (÷ (1 − βᵗ))" checked={corr} onChange={setCorr} />
        <Btn onClick={() => setSeed((s) => s + 1)}>Autre signal</Btn>
        <Legend items={[[pal.ink3, 'mesures bruitées'], [pal.blue, `moyenne des ${kWin} dernières`], [pal.orange, 'moyenne exponentielle']]} />
        <Readout>
          vₜ = β vₜ₋₁ + (1 − β) xₜ, avec v₀ = 0 : la valeur d'il y a j pas pèse (1 − β) β<sup>j</sup>.<br />
          Mémoire effective ≈ 1 / (1 − β) = <b>{fr(1 / (1 - beta), 1)}</b> pas.<br />
          {!corr && beta > 0.5 && 'Sans correction, la courbe orange part de 0 et reste trop basse au début : c\'est le biais qu\'Adam corrige.'}
          {corr && 'Adam fait exactement ce calcul sur les gradients (β₁ = 0,9) et sur leurs carrés (β₂ = 0,999).'}
        </Readout>
      </Controls>
    </div>
  );
}

/** Sequences: cobweb diagrams, limits with an ε-band, and moving averages. */
export default function Suites() {
  const [tab, setTab] = useState<'c' | 'm'>('c');
  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <Seg value={tab} onChange={setTab} options={[['c', 'Suites par récurrence et limite'], ['m', 'Moyennes mobiles et exponentielles']]} />
      {tab === 'c' ? <Cobweb /> : <Moving />}
    </div>
  );
}
