import { useState } from 'react';
import { Check, Controls, Legend, Readout, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

const S = (z: number) => 1 / (1 + Math.exp(-z));
const ACTS: Record<string, { name: string; f: (z: number) => number; d: (z: number) => number }> = {
  sigmoide: { name: 'sigmoïde', f: S, d: (z) => S(z) * (1 - S(z)) },
  tanh: { name: 'tanh', f: Math.tanh, d: (z) => 1 - Math.tanh(z) ** 2 },
  relu: { name: 'ReLU', f: (z) => Math.max(0, z), d: (z) => (z > 0 ? 1 : 0) },
  leaky: { name: 'Leaky ReLU (0,1)', f: (z) => (z > 0 ? z : 0.1 * z), d: (z) => (z > 0 ? 1 : 0.1) },
  elu: { name: 'ELU', f: (z) => (z > 0 ? z : Math.exp(z) - 1), d: (z) => (z > 0 ? 1 : Math.exp(z)) },
  gelu: { name: 'GELU', f: (z) => 0.5 * z * (1 + Math.tanh(0.7978845608 * (z + 0.044715 * z ** 3))), d: (z) => { const h = 1e-4; const g = (u: number) => 0.5 * u * (1 + Math.tanh(0.7978845608 * (u + 0.044715 * u ** 3))); return (g(z + h) - g(z - h)) / (2 * h); } },
  swish: { name: 'SiLU / swish', f: (z) => z * S(z), d: (z) => S(z) + z * S(z) * (1 - S(z)) },
  softplus: { name: 'softplus', f: (z) => Math.log1p(Math.exp(z)), d: S },
};

/** The activation functions side by side, with their derivatives: where they saturate, where the gradient dies. */
export default function Activations() {
  const pal = usePalette();
  const [on, setOn] = useState<Record<string, boolean>>({ sigmoide: true, tanh: true, relu: true, gelu: true });
  const [z, setZ] = useState(2);
  const [depth, setDepth] = useState(10);
  const colors = [pal.blue, pal.orange, pal.aqua, pal.yellow, pal.violet, pal.magenta, pal.margin, pal.ink2];
  const keys = Object.keys(ACTS);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const half = W / 2;
    const p1 = new Plot(ctx, half, H, pal, [-5, 5], [-1.5, 4], [36, 10, 24, 26]);
    p1.axes({ xlabel: 'z', ylabel: 'f(z)' });
    keys.forEach((k, i) => { if (on[k]) { p1.fn(ACTS[k].f, colors[i], 2.4); p1.dot(z, ACTS[k].f(z), colors[i], 4.5, '#fff'); } });
    p1.vline(z, pal.ink3, 1, [3, 3]);
    ctx.save(); ctx.translate(half, 0);
    const p2 = new Plot(ctx, half, H, pal, [-5, 5], [-0.2, 1.3], [36, 10, 24, 26]);
    p2.axes({ xlabel: 'z', ylabel: 'f′(z)' });
    keys.forEach((k, i) => { if (on[k]) { p2.fn(ACTS[k].d, colors[i], 2.4, [5, 3]); p2.dot(z, ACTS[k].d(z), colors[i], 4.5, '#fff'); } });
    p2.vline(z, pal.ink3, 1, [3, 3]);
    ctx.restore();
  }, [pal, on, z]);
  return (
    <div className="lab-grid">
      <Stage height={440} overlay={<>À gauche f(z), à droite f′(z) (tirets)</>}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Fonctions d'activation et leurs dérivées" />
      </Stage>
      <Controls>
        {keys.map((k, i) => <Check key={k} label={<span style={{ color: colors[i], fontWeight: 700 }}>{ACTS[k].name}</span>} checked={!!on[k]} onChange={(v) => setOn((o) => ({ ...o, [k]: v }))} />)}
        <Slider label="z (la pré-activation)" value={z} min={-5} max={5} onChange={setZ} />
        <Slider label="Profondeur (produit des dérivées)" value={depth} min={1} max={30} step={1} onChange={(v) => setDepth(Math.round(v))} format={(v) => String(v)} />
        <Readout>
          {keys.filter((k) => on[k]).map((k) => (
            <div key={k}>{ACTS[k].name} : f′(z) = <b>{fr(ACTS[k].d(z), 3)}</b>, f′(z)<sup>{depth}</sup> = <b>{(ACTS[k].d(z) ** depth).toExponential(1).replace('.', ',')}</b></div>
          ))}
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>La rétropropagation multiplie une dérivée par couche. La sigmoïde ne dépasse jamais 0,25 : après {depth} couches, le gradient est divisé par au moins 4<sup>{depth}</sup>.</p>
        <Legend items={[[pal.ink3, 'z choisi', 'dash']]} />
      </Controls>
    </div>
  );
}
