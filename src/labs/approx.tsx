import { useEffect, useRef, useState } from 'react';
import { MLP } from './mlp';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

const TARGETS: Record<string, [string, (x: number) => number]> = {
  sinus: ['sin(3x)', (x) => Math.sin(3 * x)],
  marche: ['marche', (x) => (x > 0.2 ? 0.8 : -0.5)],
  bosse: ['deux bosses', (x) => Math.exp(-8 * (x - 0.5) ** 2) - 0.7 * Math.exp(-10 * (x + 0.6) ** 2)],
  zigzag: ['dents de scie', (x) => 2 * Math.abs(((2 * x + 3) % 1 + 1) % 1 - 0.5) - 0.5],
};

/** Universal approximation: one hidden layer of N neurons sums N shifted activations; training places them. */
export default function Approx() {
  const pal = usePalette();
  const [tk, setTk] = useState('sinus');
  const [N, setN] = useState(6);
  const [act, setAct] = useState<'relu' | 'tanh' | 'sigmoid'>('relu');
  const [running, setRunning] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const net = useRef<MLP | null>(null);
  const xs = Array.from({ length: 80 }, (_, i) => -1 + (2 * i) / 79);
  const target = TARGETS[tk][1];
  // regression: reuse the MLP but read the pre-sigmoid output (logit) as the prediction
  const out = (x: number) => { const n = net.current!; const { A } = n.forward([x]); const last = A[A.length - 2]; let s = n.b[n.b.length - 1][0]; for (let i = 0; i < last.length; i++) s += last[i] * n.W[n.W.length - 1][i]; return s; };
  const build = () => { net.current = new MLP([1, N, 1], act, Math.floor(Math.random() * 1e6)); setEpoch(0); };
  useEffect(build, [N, act, tk]);
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const opt = { m: null as any };
    const loop = () => {
      const n = net.current!;
      for (let it = 0; it < 30; it++) {
        // MSE on the output logit: manual backprop through the last layer and the hidden layer
        const L = n.W.length;
        const gW = n.W.map((w) => new Float64Array(w.length)), gb = n.b.map((b) => new Float64Array(b.length));
        for (const x of xs) {
          const { A, Z } = n.forward([x]);
          const h = A[1];
          let yhat = n.b[L - 1][0]; for (let i = 0; i < h.length; i++) yhat += h[i] * n.W[L - 1][i];
          const e = (2 * (yhat - target(x))) / xs.length;
          for (let i = 0; i < h.length; i++) gW[L - 1][i] += e * h[i];
          gb[L - 1][0] += e;
          for (let i = 0; i < h.length; i++) {
            const z = Z[0][i], a = h[i];
            const d = act === 'relu' ? (z > 0 ? 1 : 0) : act === 'tanh' ? 1 - a * a : a * (1 - a);
            const dz = e * n.W[L - 1][i] * d;
            gW[0][i] += dz * x; gb[0][i] += dz;
          }
        }
        if (!opt.m) opt.m = { t: 0, m: gW.map((g) => new Float64Array(g.length)), v: gW.map((g) => new Float64Array(g.length)), mb: gb.map((g) => new Float64Array(g.length)), vb: gb.map((g) => new Float64Array(g.length)) };
        const s = opt.m; s.t++;
        const upd = (P: Float64Array, G: Float64Array, M: Float64Array, V: Float64Array) => { for (let i = 0; i < P.length; i++) { M[i] = 0.9 * M[i] + 0.1 * G[i]; V[i] = 0.999 * V[i] + 0.001 * G[i] * G[i]; P[i] -= (0.02 * M[i] / (1 - 0.9 ** s.t)) / (Math.sqrt(V[i] / (1 - 0.999 ** s.t)) + 1e-8); } };
        for (let l = 0; l < L; l++) { upd(n.W[l], gW[l], s.m[l], s.v[l]); upd(n.b[l], gb[l], s.mb[l], s.vb[l]); }
      }
      setEpoch((e) => e + 30);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, N, act, tk]);
  const mse = net.current ? xs.reduce((s, x) => s + (out(x) - target(x)) ** 2, 0) / xs.length : 0;
  const ref = useCanvas((ctx, W, H) => {
    if (!net.current) return;
    const pl = new Plot(ctx, W, H, pal, [-1.05, 1.05], [-1.6, 1.6]);
    pl.clear(); pl.axes({ xlabel: 'x' });
    const n = net.current, L = n.W.length;
    // each hidden unit's contribution w_out,i · h_i(x)
    for (let i = 0; i < n.sizes[1]; i++) pl.fn((x) => n.forward([x]).A[1][i] * n.W[L - 1][i], pal.violet, 1, [], 160);
    pl.fn(target, pal.aqua, 3, [6, 4]);
    pl.fn(out, pal.orange, 3);
  }, [pal, epoch, tk, N, act]);
  return (
    <div className="lab-grid">
      <Stage height={500} overlay={<>{N} neurones cachés · {epoch} pas d'Adam</>}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Approximation d'une fonction par un réseau à une couche cachée" />
      </Stage>
      <Controls>
        <Seg label="Fonction cible" value={tk} options={Object.entries(TARGETS).map(([k, v]) => [k, v[0]])} onChange={setTk} />
        <Slider label="Neurones cachés N" value={N} min={1} max={40} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Seg label="Activation" value={act} options={[['relu', 'ReLU'], ['tanh', 'tanh'], ['sigmoid', 'sigmoïde']]} onChange={setAct} />
        <div style={{ display: 'flex', gap: 6 }}><Btn primary onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Entraîner'}</Btn><Btn onClick={build}>Nouveaux poids</Btn></div>
        <Legend items={[[pal.aqua, 'cible', 'dash'], [pal.orange, 'réseau'], [pal.violet, 'contribution de chaque neurone']]} />
        <Readout>erreur quadratique moyenne : <b>{fr(mse, 4)}</b></Readout>
        <p className="small muted" style={{ margin: 0 }}>Avec ReLU, la sortie est une ligne brisée : N neurones donnent au plus N coudes. Les traits violets sont les briques que le réseau additionne.</p>
      </Controls>
    </div>
  );
}
