import { useState } from 'react';
import { Check, Controls, Legend, Readout, Seg, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

const canvasStyle = { width: '100%', height: '100%', display: 'block' } as const;

function NumberE() {
  const pal = usePalette();
  const [lgN, setLgN] = useState(Math.log10(4));
  const n = Math.max(1, Math.round(10 ** lgN));
  const val = (1 + 1 / n) ** n;
  useChallenge('e-millieme', Math.E - val < 0.001);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const wide = W > 640;
    const w1 = wide ? W * 0.55 : W, h1 = wide ? H : H * 0.55;
    const pl = new Plot(ctx, w1, h1, pal, [0, 1], [0.9, 2.85], [40, 12, 12, 28]);
    pl.axes({ xlabel: 'temps (années)', ylabel: 'capital (pour 1 € placé à 100 %)' });
    pl.fn(Math.exp, pal.orange, 2.5, [6, 4]);
    // staircase: interest paid n times a year
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i < n; i++) { const y = (1 + 1 / n) ** i; xs.push(i / n, (i + 1) / n); ys.push(y, y); }
    xs.push(1); ys.push(val);
    pl.line(xs, ys, pal.blue, 2.5);
    pl.hline(Math.E, pal.ink3, 1, [2, 3]);
    pl.text(`e = ${fr(Math.E, 5)}`, 0.3, Math.E - 0.03, pal.ink2, 'left', 'top', 12);
    pl.dot(1, val, pal.blue, 6, '#fff');
    ctx.save();
    if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const p2 = new Plot(ctx, wide ? W - w1 : W, wide ? H : H - h1, pal, [0, 4], [1.9, 2.8], [40, 12, 12, 28]);
    p2.axes({ xt: [0, 1, 2, 3, 4], xlabel: 'log₁₀ n', ylabel: '(1 + 1/n)ⁿ' });
    const xs2: number[] = [], ys2: number[] = [];
    for (let t = 0; t <= 4; t += 0.01) { const m = 10 ** t; xs2.push(t); ys2.push((1 + 1 / m) ** m); }
    p2.line(xs2, ys2, pal.blue, 2.2);
    p2.hline(Math.E, pal.orange, 1.5, [6, 4]);
    p2.dot(Math.log10(n), val, pal.blue, 6, '#fff');
    ctx.restore();
  }, [pal, n]);
  return (
    <div className="lab-grid">
      <Stage height={440}><canvas ref={ref} style={canvasStyle} aria-label="Intérêts composés et le nombre e" /></Stage>
      <Controls>
        <Slider label="versements d'intérêts par an, n" value={lgN} min={0} max={4} step={0.01} onChange={setLgN} format={() => String(n)} />
        <Legend items={[[pal.blue, `intérêts versés ${n} fois`], [pal.orange, 'intérêts continus : eᵗ', 'dash']]} />
        <Readout>
          (1 + 1/{n})<sup>{n}</sup> = <b>{fr(val, 6)}</b><br />
          écart avec e : {fr(Math.E - val, 6)}<br />
          {n === 1 ? 'Une fois par an : 1 € devient 2 €.' : n === 12 ? 'Tous les mois.' : n === 365 ? 'Tous les jours.' : 'Plus on verse souvent, plus on gagne, mais le gain plafonne à e.'}
        </Readout>
      </Controls>
    </div>
  );
}

const GROWTH: [string, (x: number) => number, string][] = [
  ['ln x', Math.log, 'violet'], ['√x', Math.sqrt, 'aqua'], ['x²', (x) => x * x, 'blue'], ['x¹⁰', (x) => x ** 10, 'magenta'], ['2ˣ', (x) => 2 ** x, 'orange'], ['eˣ', Math.exp, 'yellow'],
];

function Growth() {
  const pal = usePalette();
  const [scale, setScale] = useState<'lin' | 'semi' | 'loglog'>('semi');
  const [xmax, setXmax] = useState(80);
  const ref = useCanvas((ctx, W, H) => {
    const ylog = scale !== 'lin', xlog = scale === 'loglog';
    const x0 = xlog ? -1 : 0, x1 = xlog ? Math.log10(xmax) : xmax;
    const y0 = ylog ? -2 : 0, y1 = ylog ? Math.min(60, Math.log10(Math.exp(xmax)) * 1.02) : xmax * xmax * 1.3;
    const pl = new Plot(ctx, W, H, pal, [x0, x1], [y0, y1], [46, 12, 12, 30]);
    pl.clear();
    pl.axes({ xlabel: xlog ? 'log₁₀ x' : 'x', ylabel: ylog ? 'log₁₀ y' : 'y' });
    for (const [, f, c] of GROWTH) {
      const col = (pal as any)[c];
      pl.fn((u) => {
        const x = xlog ? 10 ** u : u;
        if (x <= 0) return NaN;
        const y = f(x);
        return ylog ? (y > 0 ? Math.log10(y) : NaN) : y;
      }, col, 2.6, [], 600);
    }
    if (xmax > 60) {
      const cross = 58.77;
      const X = xlog ? Math.log10(cross) : cross, Y = ylog ? 10 * Math.log10(cross) : cross ** 10;
      if (Y <= y1) { pl.dot(X, Y, pal.ink, 6, '#fff'); pl.text('2ˣ dépasse x¹⁰', X, Y + (y1 - y0) * 0.04, pal.ink, 'center', 'bottom', 12, true); }
    }
  }, [pal, scale, xmax]);
  return (
    <div className="lab-grid">
      <Stage height={460}><canvas ref={ref} style={canvasStyle} aria-label="Croissances comparées sur différentes échelles" /></Stage>
      <Controls>
        <Seg label="Échelle" value={scale} onChange={setScale} options={[['lin', 'linéaire'], ['semi', 'log en y'], ['loglog', 'log-log']]} />
        <Slider label="x jusqu'à" value={xmax} min={5} max={120} step={1} onChange={setXmax} format={(v) => String(v)} />
        <Legend items={GROWTH.map(([l, , c]) => [(pal as any)[c], l] as [string, string])} />
        <Readout>
          {scale === 'semi' ? 'En log sur y, une exponentielle aˣ devient une droite de pente log₁₀ a ; les puissances, des courbes qui s\'aplatissent.' : scale === 'loglog' ? 'En log-log, une puissance xᵏ devient une droite de pente k ; les exponentielles se redressent et finissent par tout dépasser.' : 'En linéaire, on ne voit presque rien : x¹⁰, 2ˣ et eˣ sortent du cadre aussitôt, et ln x reste collé à l\'axe. D\'où les échelles logarithmiques.'}<br />
          ln x ≪ xᵏ ≪ aˣ pour x assez grand (k &gt; 0, a &gt; 1).
        </Readout>
      </Controls>
    </div>
  );
}

function Sigmoid() {
  const pal = usePalette();
  const [x, setX] = useState(1.2);
  const [tanh, setTanh] = useState(false);
  const s = 1 / (1 + Math.exp(-x));
  const ref = useCanvas((ctx, W, H) => {
    const asp = (W - 50) / (H - 45);
    const pl = new Plot(ctx, W, H, pal, [-4 * asp, 4 * asp], [-4, 4], [36, 10, 10, 28]);
    pl.clear(); pl.axes({ xlabel: 'x' });
    pl.hline(0, pal.ink3, 1); pl.vline(0, pal.ink3, 1);
    pl.fn((u) => u, pal.ink3, 1, [5, 4]);
    pl.hline(1, pal.rule2, 1, [2, 3]);
    pl.fn((u) => 1 / (1 + Math.exp(-u)), pal.blue, 3);
    pl.fn((p) => (p > 0 && p < 1 ? Math.log(p / (1 - p)) : NaN), pal.orange, 3, [], 800);
    if (tanh) pl.fn(Math.tanh, pal.aqua, 2.5, [6, 3]);
    pl.dot(x, s, pal.blue, 6, '#fff');
    pl.dot(s, x, pal.orange, 6, '#fff');
    pl.dot(-x, 1 - s, pal.violet, 5);
  }, [pal, x, tanh]);
  return (
    <div className="lab-grid">
      <Stage height={460}><canvas ref={ref} style={canvasStyle} aria-label="Sigmoïde et logit" /></Stage>
      <Controls>
        <Slider label="x (le score)" value={x} min={-4} max={4} step={0.01} onChange={setX} />
        <Check label="montrer tanh x = 2σ(2x) − 1" checked={tanh} onChange={setTanh} />
        <Legend items={[[pal.blue, 'σ(x) = 1 / (1 + e⁻ˣ)'], [pal.orange, 'logit p = ln(p / (1 − p))'], [pal.violet, 'σ(−x) = 1 − σ(x)']]} />
        <Readout>
          σ({fr(x, 2)}) = <b>{fr(s, 4)}</b><br />
          cote p / (1 − p) = {fr(s / (1 - s), 3)} = e<sup>{fr(x, 2)}</sup><br />
          logit({fr(s, 4)}) = <b>{fr(Math.log(s / (1 - s)), 2)}</b> : on retrouve x.<br />
          Une régression logistique prédit le logit par une fonction affine des features.
        </Readout>
      </Controls>
    </div>
  );
}

/** Exponential and logarithm: the number e, comparative growth on log scales, sigmoid and logit. */
export default function ExpLog() {
  const [tab, setTab] = useState<'e' | 'g' | 's'>('e');
  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <Seg value={tab} onChange={setTab} options={[['e', 'Le nombre e'], ['g', 'Croissances comparées'], ['s', 'Sigmoïde et logit']]} />
      {tab === 'e' ? <NumberE /> : tab === 'g' ? <Growth /> : <Sigmoid />}
    </div>
  );
}
