import { useMemo, useState } from 'react';
import { Btn, Controls, Legend, Readout, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

const T = 40;
const sig = (x: number) => 1 / (1 + Math.exp(-x));

/** A one-number RNN against a one-number LSTM: who keeps the signal of step 0, and how far back the gradient flows. */
export default function Lstm() {
  const pal = usePalette();
  const [w, setW] = useState(0.9);
  const [bf, setBf] = useState(5);
  const [bi, setBi] = useState(-6);
  const [noise, setNoise] = useState(0.3);
  const [seed, setSeed] = useState(2);
  const sim = useMemo(() => {
    const r = rng(seed);
    const x = Array.from({ length: T }, (_, t) => (t === 0 ? 1 : noise * (r.u() * 2 - 1)));
    // vanilla RNN, one unit
    const h: number[] = []; let hp = 0;
    for (let t = 0; t < T; t++) { hp = Math.tanh(w * hp + 1.5 * x[t]); h.push(hp); }
    // LSTM, one unit: the input gate opens for strong inputs, the forget gate is a bias
    const c: number[] = [], hl: number[] = [], f: number[] = [], i: number[] = [];
    let cp = 0;
    for (let t = 0; t < T; t++) {
      const ft = sig(bf), it = sig(bi + 8 * Math.abs(x[t])), gt = Math.tanh(2 * x[t]);
      cp = ft * cp + it * gt;
      c.push(cp); hl.push(sig(2) * Math.tanh(cp)); f.push(ft); i.push(it);
    }
    // gradients of the last state with respect to the state at step t
    const gR: number[] = new Array(T).fill(1), gL: number[] = new Array(T).fill(1);
    for (let t = T - 2; t >= 0; t--) { gR[t] = gR[t + 1] * Math.abs(w * (1 - h[t + 1] ** 2)); gL[t] = gL[t + 1] * f[t + 1]; }
    return { x, h, c, hl, f, i, gR, gL };
  }, [w, bf, bi, noise, seed]);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const ts = Array.from({ length: T }, (_, t) => t);
    const h1 = H * 0.17, h2 = H * 0.45, h3 = H - h1 - h2;
    const p1 = new Plot(ctx, W, h1, pal, [-3.5, T - 0.5], [-1.1, 1.1], [52, 14, 10, 6]);
    p1.axes({ xt: [], yt: [-1, 0, 1], ylabel: 'entrée xₜ' });
    p1.bars(ts, sim.x, 0.7, pal.ink3, 0.7);
    p1.bars([0], [1], 0.7, pal.magenta, 0.95);
    ctx.save(); ctx.translate(0, h1);
    const p2 = new Plot(ctx, W, h2, pal, [-3.5, T - 0.5], [-1.1, 1.1], [52, 14, 34, 30]);
    p2.axes({ xt: [0, 10, 20, 30, 39], yt: [-1, 0, 1], ylabel: 'état' });
    p2.hline(0, pal.ink3, 1);
    p2.line(ts, sim.h, pal.orange, 2.5);
    p2.line(ts, sim.c, pal.blue, 2.8);
    p2.line(ts, sim.hl, pal.blue, 1.4, [5, 3]);
    // gate strips
    const strip = (vals: number[], y: number, col: string, name: string) => {
      vals.forEach((v, t) => { ctx.fillStyle = col; ctx.globalAlpha = 0.08 + 0.85 * v; ctx.fillRect(p2.X(t - 0.5) + 0.5, y, p2.X(t + 0.5) - p2.X(t - 0.5) - 1, 9); });
      ctx.globalAlpha = 1; ctx.fillStyle = pal.ink2; ctx.font = '11px "Atkinson Hyperlegible Next", system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(name, p2.l - 4, y + 4.5);
    };
    strip(sim.f, 6, pal.aqua, 'oubli f');
    strip(sim.i, 18, pal.violet, 'entrée i');
    ctx.restore();
    ctx.save(); ctx.translate(0, h1 + h2);
    const lg = (v: number) => Math.max(-12, Math.log10(Math.max(1e-12, v)));
    const p3 = new Plot(ctx, W, h3, pal, [-3.5, T - 0.5], [-12.5, 1.6], [52, 14, 8, 30]);
    p3.axes({ xt: [0, 10, 20, 30, 39], yt: [-12, -8, -4, 0], xlabel: 'pas de temps t', ylabel: 'log₁₀ |∂ état final / ∂ état t|' });
    p3.line(ts, sim.gR.map(lg), pal.orange, 2.5);
    p3.line(ts, sim.gL.map(lg), pal.blue, 2.8);
    ctx.restore();
  }, [pal, sim]);
  const kept = (v: number) => `${fr(100 * v, 0)} %`;
  useChallenge('garder', noise >= 0.5 && sim.c[T - 1] >= 0.8 * sim.c[0]);
  useChallenge('rnn', noise >= 0.3 && sim.h[T - 1] > 0.5);
  return (
    <div className="lab-grid">
      <Stage height={540}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Entrées, états d'un RNN et d'un LSTM, portes, et gradient à travers le temps" /></Stage>
      <Controls>
        <h3 style={{ color: pal.orange }}>RNN : hₜ = tanh(w hₜ₋₁ + 1,5 xₜ)</h3>
        <Slider label="poids récurrent w" value={w} min={0} max={2} step={0.01} onChange={setW} />
        <h3 style={{ color: pal.blue }}>LSTM : cₜ = fₜ cₜ₋₁ + iₜ gₜ</h3>
        <Slider label="biais de la porte d'oubli (fₜ = σ(b_f))" value={bf} min={-3} max={8} step={0.1} onChange={setBf} />
        <Slider label="biais de la porte d'entrée (fermée au bruit si très négatif)" value={bi} min={-8} max={2} step={0.1} onChange={setBi} />
        <h3>Les données</h3>
        <Slider label="bruit après le signal" value={noise} min={0} max={1} step={0.01} onChange={setNoise} />
        <Btn onClick={() => setSeed((s) => s + 1)}>Autre bruit</Btn>
        <Legend items={[[pal.magenta, 'le signal, au pas 0'], [pal.orange, 'état du RNN'], [pal.blue, 'cellule du LSTM'], [pal.blue, 'sortie hₜ du LSTM', 'dash']]} />
        <Readout>
          Au pas {T - 1}, il reste du signal : RNN <b>{fr(sim.h[T - 1], 2)}</b> (au départ {fr(sim.h[0], 2)}), cellule LSTM <b>{fr(sim.c[T - 1], 2)}</b> (au départ {fr(sim.c[0], 2)}).<br />
          Gradient de l'état final par rapport au pas 0 : RNN <b>{sim.gR[0] < 1e-12 ? '< 10⁻¹²' : sim.gR[0].toExponential(1).replace('.', ',')}</b>, LSTM <b>{sim.gL[0].toExponential(1).replace('.', ',')}</b>.<br />
          f = {fr(sim.f[1], 3)} : la cellule garde {kept(sim.f[1])} d'elle-même à chaque pas, soit {kept(sim.f[1] ** (T - 1))} après {T - 1} pas.
        </Readout>
      </Controls>
    </div>
  );
}
