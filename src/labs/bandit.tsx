import { useEffect, useMemo, useRef, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, useLoop, usePalette, useReducedMotion } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

type Algo = 'eps' | 'ucb' | 'ts';
const NAMES: Record<Algo, string> = { eps: 'ε-greedy', ucb: 'UCB', ts: 'Thompson' };
const ALGOS: Algo[] = ['eps', 'ucb', 'ts'];

function lgamma(x: number): number {
  const g = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1;
  let a = 0.99999999999980993;
  const t = x + 7.5;
  for (let i = 0; i < 8; i++) a += g[i] / (x + i + 1);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
const betaPdf = (x: number, a: number, b: number) => Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x) + lgamma(a + b) - lgamma(a) - lgamma(b));

function gamma(r: ReturnType<typeof rng>, k: number): number {
  if (k < 1) return gamma(r, k + 1) * Math.pow(r.u(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do { x = r.n(); v = 1 + c * x; } while (v <= 0);
    v = v * v * v;
    const u = r.u();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
const betaSample = (r: ReturnType<typeof rng>, a: number, b: number) => { const x = gamma(r, a), y = gamma(r, b); return x / (x + y); };

type Agent = { algo: Algo; n: number[]; s: number[]; t: number; regret: number[]; last: number; r: ReturnType<typeof rng> };
const newAgent = (algo: Algo, K: number, seed: number): Agent => ({ algo, n: Array(K).fill(0), s: Array(K).fill(0), t: 0, regret: [0], last: -1, r: rng(seed) });

function choose(a: Agent, eps: number, c: number): number {
  const K = a.n.length;
  if (a.algo === 'eps') {
    if (a.r.u() < eps) return Math.floor(a.r.u() * K);
    let best = 0, bv = -1;
    for (let k = 0; k < K; k++) { const m = a.n[k] ? a.s[k] / a.n[k] : 0.5; if (m > bv + 1e-12 || (Math.abs(m - bv) < 1e-12 && a.r.u() < 0.5)) { bv = m; best = k; } }
    return best;
  }
  if (a.algo === 'ucb') {
    for (let k = 0; k < K; k++) if (a.n[k] === 0) return k;
    let best = 0, bv = -Infinity;
    for (let k = 0; k < K; k++) { const u = a.s[k] / a.n[k] + c * Math.sqrt((2 * Math.log(a.t + 1)) / a.n[k]); if (u > bv) { bv = u; best = k; } }
    return best;
  }
  let best = 0, bv = -1;
  for (let k = 0; k < K; k++) { const x = betaSample(a.r, 1 + a.s[k], 1 + a.n[k] - a.s[k]); if (x > bv) { bv = x; best = k; } }
  return best;
}

function step(a: Agent, probs: number[], eps: number, c: number) {
  const k = choose(a, eps, c);
  const win = a.r.u() < probs[k] ? 1 : 0;
  a.n[k]++; a.s[k] += win; a.t++; a.last = k;
  const best = Math.max(...probs);
  a.regret.push(a.regret[a.regret.length - 1] + best - probs[k]);
}

function makeProbs(K: number, seed: number, hard: boolean) {
  const r = rng(seed * 7919 + K);
  if (hard) { const base = 0.45 + 0.1 * r.u(); return Array.from({ length: K }, (_, k) => base + (k === 0 ? 0.06 : 0.06 * r.u() - 0.01)).map((x) => Math.min(0.97, x)).sort(() => r.u() - 0.5); }
  return Array.from({ length: K }, () => 0.1 + 0.8 * r.u());
}

/** Multi-armed bandit: explore or exploit, with ε-greedy, UCB and Thompson sampling, compared by their regret. */
export default function Bandit() {
  const pal = usePalette();
  const reduced = useReducedMotion();
  const [K, setK] = useState(5);
  const [seed, setSeed] = useState(5);
  const [hard, setHard] = useState(false);
  const [eps, setEps] = useState(0.1);
  const [c, setC] = useState(1);
  const [view, setView] = useState<Algo>('ts');
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [, setTick] = useState(0);
  const [avg, setAvg] = useState<Record<Algo, number[]> | null>(null);
  const probs = useMemo(() => makeProbs(K, seed, hard), [K, seed, hard]);
  const agents = useRef<Agent[]>([]);
  const T = 1000;
  const reset = () => { agents.current = ALGOS.map((a, i) => newAgent(a, K, seed * 31 + i * 1009 + 7)); setTick((t) => t + 1); };
  useEffect(() => { reset(); setAvg(null); setRunning(false); }, [probs]);
  useEffect(() => { setAvg(null); }, [eps, c]);
  const advance = (m: number) => {
    for (const a of agents.current) for (let i = 0; i < m && a.t < T; i++) step(a, probs, eps, c);
    if (agents.current[0]?.t >= T) setRunning(false);
    setTick((t) => t + 1);
  };
  useLoop(running, () => advance(reduced ? 20 : speed));
  const runAverage = () => {
    const out = {} as Record<Algo, number[]>;
    const R = 200;
    for (const algo of ALGOS) {
      const acc = new Float64Array(T + 1);
      for (let rep = 0; rep < R; rep++) {
        const a = newAgent(algo, K, 100000 + rep * 17 + ALGOS.indexOf(algo));
        for (let t = 0; t < T; t++) step(a, probs, eps, c);
        for (let t = 0; t <= T; t++) acc[t] += a.regret[t] / R;
      }
      out[algo] = Array.from(acc);
    }
    setAvg(out);
  };
  useChallenge('ucb', !!avg && avg.ucb[T] < Math.min(avg.eps[T], avg.ts[T]));
  const colors: Record<Algo, string> = { eps: pal.orange, ucb: pal.aqua, ts: pal.violet };
  const shown = agents.current.find((a) => a.algo === view);
  const best = probs.indexOf(Math.max(...probs));
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    if (!shown) return;
    const wide = W > 640;
    const w1 = wide ? W * 0.55 : W, h1 = wide ? H : H * 0.55;
    const pl = new Plot(ctx, w1, h1, pal, [-0.6, K - 0.4], [0, 1.08], [40, 8, 14, 46]);
    pl.axes({ xt: [], yt: [0, 0.25, 0.5, 0.75, 1], ylabel: 'probabilité de gain' });
    const maxN = Math.max(1, ...shown.n);
    for (let k = 0; k < K; k++) {
      const n = shown.n[k], m = n ? shown.s[k] / n : NaN;
      // pulls
      ctx.fillStyle = k === shown.last ? pal.ink : pal.ink3; ctx.globalAlpha = 0.25 + 0.5 * (n / maxN);
      const bw = (pl.X(1) - pl.X(0)) * 0.7;
      ctx.fillRect(pl.X(k) - bw / 2, pl.Y(0) + 6, bw * (n / maxN), 6); ctx.globalAlpha = 1;
      pl.text(`${n}×`, k, -0.075, k === best ? pal.good : pal.ink2, 'center', 'top', 11.5, k === best);
      if (view === 'ts') {
        const a = 1 + shown.s[k], b = 1 + n - shown.s[k];
        let mx = 0; const ys: number[] = [];
        for (let i = 1; i < 120; i++) { const v = betaPdf(i / 120, a, b); ys.push(v); if (v > mx) mx = v; }
        ctx.fillStyle = pal.violet; ctx.globalAlpha = 0.28; ctx.beginPath();
        const half = (pl.X(1) - pl.X(0)) * 0.42;
        ys.forEach((v, i) => ctx.lineTo(pl.X(k) + (v / mx) * half, pl.Y((i + 1) / 120)));
        for (let i = ys.length - 1; i >= 0; i--) ctx.lineTo(pl.X(k) - (ys[i] / mx) * half, pl.Y((i + 1) / 120));
        ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
      }
      if (view === 'ucb' && n > 0) {
        const u = Math.min(1.06, m + c * Math.sqrt((2 * Math.log(shown.t + 1)) / n));
        ctx.strokeStyle = pal.aqua; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(pl.X(k), pl.Y(m)); ctx.lineTo(pl.X(k), pl.Y(u)); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(pl.X(k) - 8, pl.Y(u)); ctx.lineTo(pl.X(k) + 8, pl.Y(u)); ctx.stroke();
      }
      ctx.strokeStyle = pal.ink; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(pl.X(k) - 16, pl.Y(probs[k])); ctx.lineTo(pl.X(k) + 16, pl.Y(probs[k])); ctx.stroke(); ctx.setLineDash([]);
      if (n > 0) pl.dot(k, m, colors[view], k === shown.last ? 7 : 5, '#fff');
    }
    ctx.save();
    if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const W2 = wide ? W - w1 : W, H2 = wide ? H : H - h1;
    const curves = agents.current.map((a) => a.regret);
    const top = Math.max(5, ...curves.map((r) => r[r.length - 1]), ...(avg ? ALGOS.map((a) => avg[a][T]) : [])) * 1.1;
    const p2 = new Plot(ctx, W2, H2, pal, [0, T], [0, top], [42, 12, 14, 30]);
    p2.axes({ xlabel: 'tirages t', ylabel: 'regret cumulé' });
    if (avg) ALGOS.forEach((a) => p2.line(avg[a].map((_, i) => i), avg[a], colors[a], 3.5));
    agents.current.forEach((a) => p2.line(a.regret.map((_, i) => i), a.regret, colors[a.algo], 1.5, avg ? [5, 4] : []));
    ctx.restore();
  }, [pal, K, probs, view, avg, c, shown?.t, running]);
  const done = shown?.t ?? 0;
  return (
    <div className="lab-grid">
      <Stage height={460}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Les bras du bandit et le regret cumulé" />
      </Stage>
      <Controls>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <Btn primary onClick={() => setRunning((r) => !r)} disabled={done >= T}>{running ? 'Pause' : done ? 'Reprendre' : 'Lancer'}</Btn>
          <Btn onClick={() => advance(1)} disabled={running || done >= T}>Un tirage</Btn>
          <Btn onClick={() => { setRunning(false); reset(); }}>Recommencer</Btn>
        </div>
        <Seg label="Agent affiché à gauche" value={view} onChange={setView} options={ALGOS.map((a) => [a, NAMES[a]] as [Algo, string])} />
        <Slider label="Nombre de bras K" value={K} min={2} max={10} step={1} onChange={(v) => setK(Math.round(v))} format={(v) => String(v)} />
        <Slider label="ε (ε-greedy)" value={eps} min={0} max={0.5} step={0.01} onChange={setEps} />
        <Slider label="c (UCB)" value={c} min={0} max={2} step={0.05} onChange={setC} />
        <Slider label="Vitesse" value={speed} min={1} max={30} step={1} onChange={setSpeed} format={(v) => `${v} / image`} />
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <Btn onClick={() => setSeed((s) => s + 1)}>Nouveaux bras</Btn>
          <Btn onClick={() => setHard((h) => !h)}>{hard ? 'Bras bien séparés' : 'Bras presque égaux'}</Btn>
        </div>
        <Btn onClick={runAverage}>Moyenne sur 200 parties</Btn>
        <Legend items={[[pal.orange, 'ε-greedy'], [pal.aqua, 'UCB'], [pal.violet, 'Thompson'], [pal.ink, 'vraie probabilité', 'dash']]} />
        <p className="small muted" style={{ margin: 0 }}>{view === 'ts' ? 'En violet, ce que l\'agent croit de chaque bras (loi Beta) : large = incertain.' : view === 'ucb' ? 'La barre monte jusqu\'à la borne optimiste : UCB joue la plus haute.' : 'Le point est la moyenne observée de chaque bras.'} En bas, le nombre de tirages de chaque bras.</p>
        <Readout>
          tirage {done} / {T} ; meilleur bras : <b>{best + 1}</b> (p = {fr(probs[best], 2)})<br />
          au hasard, le regret serait d'environ {fr(done * (probs[best] - probs.reduce((a, b) => a + b, 0) / K), 0)}<br />
          {agents.current.map((a) => (
            <span key={a.algo}>{NAMES[a.algo]} : regret <b>{fr(a.regret[a.regret.length - 1], 1)}</b>, meilleur bras joué {a.t ? fr((100 * a.n[best]) / a.t, 0) : 0} %<br /></span>
          ))}
        </Readout>
      </Controls>
    </div>
  );
}
