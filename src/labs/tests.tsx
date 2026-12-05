import { useEffect, useMemo, useRef, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, useLoop, usePalette, useReducedMotion } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

/** Standard normal CDF (Zelen and Severo's approximation, absolute error below 7.5e-8). */
export function Phi(x: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp(-x * x / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}
/** Inverse of Phi (Acklam's algorithm, relative error below 1.2e-9). */
export function PhiInv(p: number) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = (q: number) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
const zq = PhiInv;

const pct = (x: number, d = 1) => `${fr(100 * x, d)} %`;

function Permutation() {
  const pal = usePalette();
  const reduced = useReducedMotion();
  const [n, setN] = useState(15);
  const [delta, setDelta] = useState(0.6);
  const [seed, setSeed] = useState(6);
  const { A, B, obs } = useMemo(() => {
    const r = rng(seed * 97 + n);
    const A = Array.from({ length: n }, () => r.n()), B = Array.from({ length: n }, () => delta + r.n());
    const m = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
    return { A, B, obs: m(B) - m(A) };
  }, [n, delta, seed]);
  const perms = useRef<number[]>([]);
  const last = useRef<boolean[] | null>(null);
  const [count, setCount] = useState(0);
  const [running, setRunning] = useState(false);
  const r = useRef(rng(1));
  useEffect(() => { perms.current = []; last.current = null; setCount(0); setRunning(false); r.current = rng(seed * 13 + 5); }, [A, B]);
  const TOTAL = 2000;
  const permute = (k: number) => {
    const all = [...A, ...B];
    for (let j = 0; j < k && perms.current.length < TOTAL; j++) {
      const idx = all.map((_, i) => i);
      for (let i = idx.length - 1; i > 0; i--) { const t = Math.floor(r.current.u() * (i + 1)); [idx[i], idx[t]] = [idx[t], idx[i]]; }
      const inB = new Array(all.length).fill(false); idx.slice(0, n).forEach((i) => (inB[i] = true));
      let sa = 0, sb = 0; all.forEach((v, i) => (inB[i] ? (sb += v) : (sa += v)));
      perms.current.push(sb / n - sa / n);
      last.current = inB;
    }
    setCount(perms.current.length);
    if (perms.current.length >= TOTAL) setRunning(false);
  };
  useLoop(running, () => permute(reduced ? 200 : 25));
  const C = perms.current.filter((t) => Math.abs(t) >= Math.abs(obs) - 1e-12).length;
  const p = (C + 1) / (count + 1);
  useChallenge('perm', count >= 1000 && p < 0.01);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const all = [...A, ...B];
    const lo = Math.min(...all) - 0.3, hi = Math.max(...all) + 0.3;
    const top = new Plot(ctx, W, 130, pal, [lo, hi], [0, 3], [44, 14, 10, 24]);
    top.axes({ yt: [], xlabel: 'mesure' });
    const inB = last.current;
    all.forEach((v, i) => {
      const isB = i >= n, now = inB ? inB[i] : isB;
      top.dot(v, now ? 2 : 1, isB ? pal.orange : pal.blue, 5, inB ? undefined : '#fff', !!inB && now !== isB);
    });
    top.text(inB ? 'groupe B après permutation' : 'groupe B (traité)', lo, 2.55, pal.ink2, 'left', 'bottom', 11.5);
    top.text(inB ? 'groupe A après permutation' : 'groupe A (témoin)', lo, 1.55, pal.ink2, 'left', 'bottom', 11.5);
    ctx.save(); ctx.translate(0, 130);
    const span = Math.max(Math.abs(obs) * 1.3, 4 * Math.sqrt(2 / n));
    const bins = 41, w = (2 * span) / bins, hist = new Array(bins).fill(0);
    perms.current.forEach((t) => { const b = Math.floor((t + span) / w); if (b >= 0 && b < bins) hist[b]++; });
    const mx = Math.max(5, ...hist);
    const pl = new Plot(ctx, W, H - 130, pal, [-span, span], [0, mx * 1.1], [44, 14, 10, 30]);
    pl.axes({ xlabel: 'différence des moyennes (B − A)', ylabel: 'permutations' });
    hist.forEach((h, b) => {
      const x = -span + (b + 0.5) * w;
      pl.bars([x], [h], w * 0.95, Math.abs(x) >= Math.abs(obs) ? pal.orange : pal.ink3, Math.abs(x) >= Math.abs(obs) ? 0.85 : 0.45);
    });
    pl.vline(obs, pal.orange, 2.5); pl.vline(-obs, pal.orange, 1.2, [4, 3]);
    pl.text(`observée : ${fr(obs, 2)}`, obs, mx * 1.05, pal.orange, obs > 0 ? 'right' : 'left', 'middle', 12, true);
    ctx.restore();
  }, [pal, A, B, count, obs]);
  return (
    <div className="lab-grid">
      <Stage height={470}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Deux groupes et la loi de la différence sous permutation" /></Stage>
      <Controls>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <Btn primary onClick={() => setRunning((x) => !x)} disabled={count >= TOTAL}>{running ? 'Pause' : count ? 'Continuer' : `Lancer ${TOTAL} permutations`}</Btn>
          <Btn onClick={() => permute(1)} disabled={running || count >= TOTAL}>Une permutation</Btn>
        </div>
        <Slider label="Effet réel δ (en écarts-types)" value={delta} min={0} max={1.5} step={0.05} onChange={setDelta} />
        <Slider label="Taille de chaque groupe n" value={n} min={5} max={60} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Btn onClick={() => setSeed((s) => s + 1)}>Nouvelle expérience</Btn>
        <Legend items={[[pal.blue, 'groupe A'], [pal.orange, 'groupe B'], [pal.orange, 'au moins aussi extrême que l\'observé']]} />
        <Readout>
          différence observée : <b>{fr(obs, 3)}</b><br />
          {count ? <>{C} permutations sur {count} sont au moins aussi extrêmes<br />p-valeur = (C + 1) / (B + 1) = <b>{fr(p, 4)}</b></> : 'Sous H₀, les étiquettes A et B ne comptent pas : on les rebat et l\'on regarde la différence qu\'on obtient par hasard.'}
        </Readout>
      </Controls>
    </div>
  );
}

function Power() {
  const pal = usePalette();
  const [delta, setDelta] = useState(0.5);
  const [n, setN] = useState(30);
  const [alpha, setAlpha] = useState(0.05);
  const [seed, setSeed] = useState(1);
  const M = 2000;
  const za = zq(1 - alpha / 2);
  const powerAt = (m: number, d = delta) => { const s = d * Math.sqrt(m / 2); return Phi(s - za) + Phi(-s - za); };
  const ps = useMemo(() => {
    const r = rng(seed * 31 + n);
    const s = delta * Math.sqrt(n / 2);
    const h1: number[] = [], h0: number[] = [];
    for (let i = 0; i < M; i++) { const z1 = s + r.n(), z0 = r.n(); h1.push(2 * (1 - Phi(Math.abs(z1)))); h0.push(2 * (1 - Phi(Math.abs(z0)))); }
    return { h1, h0 };
  }, [delta, n, seed]);
  useChallenge('n80', Math.abs(delta - 0.5) < 1e-6 && powerAt(n) >= 0.8);
  const rej1 = ps.h1.filter((p) => p < alpha).length / M, rej0 = ps.h0.filter((p) => p < alpha).length / M;
  let n80 = NaN;
  if (delta > 0) for (let m = 2; m <= 5000; m++) if (powerAt(m) >= 0.8) { n80 = m; break; }
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const wide = W > 640, w1 = wide ? W * 0.5 : W, h1 = wide ? H : H * 0.5;
    const bins = 20, c0 = new Array(bins).fill(0), c1 = new Array(bins).fill(0);
    ps.h0.forEach((p) => c0[Math.min(bins - 1, Math.floor(p * bins))]++);
    ps.h1.forEach((p) => c1[Math.min(bins - 1, Math.floor(p * bins))]++);
    const mx = Math.max(...c0, ...c1) * 1.1;
    const pl = new Plot(ctx, w1, h1, pal, [0, 1], [0, mx], [44, 12, 14, 30]);
    pl.axes({ xlabel: 'p-valeur', ylabel: `expériences (sur ${M})` });
    pl.bars(c0.map((_, b) => (b + 0.5) / bins - 0.012), c0, 0.022, pal.ink3, 0.55);
    if (delta > 0) pl.bars(c1.map((_, b) => (b + 0.5) / bins + 0.012), c1, 0.022, pal.blue, 0.85);
    pl.vline(alpha, pal.bad, 2, [5, 3]);
    pl.text(`α = ${fr(alpha, 2)}`, alpha + 0.01, mx * 0.95, pal.bad, 'left', 'middle', 12, true);
    ctx.save(); if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const p2 = new Plot(ctx, wide ? W - w1 : W, wide ? H : H - h1, pal, [0, 200], [0, 1], [44, 12, 14, 30]);
    p2.axes({ xlabel: 'n par groupe', ylabel: 'puissance', yt: [0, 0.2, 0.4, 0.6, 0.8, 1] });
    p2.hline(0.8, pal.ink3, 1, [3, 3]);
    p2.hline(alpha, pal.bad, 1, [3, 3]);
    for (const d of [0.2, 0.5, 0.8]) if (Math.abs(d - delta) > 0.01) p2.fn((m) => powerAt(Math.max(1, m), d), pal.ink3, 1.2, [], 200);
    p2.fn((m) => powerAt(Math.max(1, m)), pal.blue, 3, [], 300);
    p2.dot(Math.min(200, n), powerAt(n), pal.blue, 6, '#fff');
    if (n80 <= 200) p2.vline(n80, pal.blue, 1, [2, 3]);
    ctx.restore();
  }, [pal, ps, alpha, delta, n]);
  return (
    <div className="lab-grid">
      <Stage height={440}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Histogramme des p-valeurs et courbe de puissance" /></Stage>
      <Controls>
        <Slider label="Effet réel δ (en écarts-types)" value={delta} min={0} max={1.2} step={0.05} onChange={setDelta} />
        <Slider label="n par groupe" value={n} min={3} max={200} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Seuil α" value={alpha} min={0.005} max={0.2} step={0.005} onChange={setAlpha} format={(v) => fr(v, 3)} />
        <Btn onClick={() => setSeed((s) => s + 1)}>Relancer les {M} expériences</Btn>
        <Legend items={[[pal.ink3, 'p-valeurs si H₀ est vraie (δ = 0)'], [pal.blue, `p-valeurs avec δ = ${fr(delta, 2)}`], [pal.bad, 'seuil α', 'dash']]} />
        <Readout>
          Sans effet, on rejette quand même <b>{pct(rej0)}</b> des fois : l'erreur de type I, ≈ α.<br />
          {delta > 0 ? <>Avec l'effet, on le détecte <b>{pct(rej1)}</b> des fois : la puissance (théorie : {pct(powerAt(n))}).<br />
            Pour 80 % de puissance : <b>n ≈ {Number.isFinite(n80) ? n80 : '> 5 000'}</b> par groupe.</> : 'Mets un effet δ > 0 pour voir la puissance.'}
        </Readout>
      </Controls>
    </div>
  );
}

function Multiple() {
  const pal = usePalette();
  const [m, setM] = useState(20);
  const [alpha, setAlpha] = useState(0.05);
  const [seed, setSeed] = useState(1);
  const [tally, setTally] = useState({ runs: 0, any: 0, anyB: 0 });
  const ps = useMemo(() => { const r = rng(seed * 7 + m); return Array.from({ length: m }, () => r.u()); }, [m, seed]);
  useChallenge('bonferroni', m === 100 && tally.runs >= 500);
  const disc = ps.filter((p) => p < alpha).length, discB = ps.filter((p) => p < alpha / m).length;
  useEffect(() => { setTally({ runs: 0, any: 0, anyB: 0 }); }, [m, alpha]);
  const rerun = (k: number) => {
    let any = 0, anyB = 0;
    for (let j = 0; j < k; j++) { const r = rng(10000 + tally.runs + j + seed * 1000 + m); let a = false, b = false; for (let i = 0; i < m; i++) { const p = r.u(); if (p < alpha) a = true; if (p < alpha / m) b = true; } any += +a; anyB += +b; }
    setTally((t) => ({ runs: t.runs + k, any: t.any + any, anyB: t.anyB + anyB }));
    setSeed((s) => s + 1);
  };
  const ref = useCanvas((ctx, W, H) => {
    const sorted = ps.map((p, i) => [p, i] as [number, number]).sort((a, b) => a[0] - b[0]);
    const pl = new Plot(ctx, W, H, pal, [-0.5, m - 0.5], [0, 1], [44, 12, 14, 30]);
    pl.clear(); pl.axes({ xt: [], ylabel: 'p-valeur (triées)' });
    sorted.forEach(([p], k) => pl.bars([k], [p], 0.8, p < alpha / m ? pal.bad : p < alpha ? pal.orange : pal.ink3, 0.8));
    pl.hline(alpha, pal.orange, 2, [5, 3]);
    pl.hline(alpha / m, pal.bad, 2);
    pl.text(`α = ${fr(alpha, 2)}`, m - 0.6, alpha, pal.orange, 'right', 'bottom', 12, true);
    pl.text(`Bonferroni α/m = ${fr(alpha / m, 4)}`, m - 0.6, alpha / m + 0.06, pal.bad, 'right', 'bottom', 12, true);
    pl.text(`${m} tests, tous sans effet`, -0.4, 0.97, pal.ink2, 'left', 'top', 12);
  }, [pal, ps, alpha]);
  return (
    <div className="lab-grid">
      <Stage height={420}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="p-valeurs de tests sans effet, seuil α et seuil de Bonferroni" /></Stage>
      <Controls>
        <Slider label="Nombre de tests m (aucun effet réel)" value={m} min={1} max={100} step={1} onChange={(v) => setM(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Seuil α" value={alpha} min={0.01} max={0.1} step={0.005} onChange={setAlpha} format={(v) => fr(v, 3)} />
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <Btn primary onClick={() => rerun(1)}>Relancer</Btn>
          <Btn onClick={() => rerun(500)}>Relancer 500 fois</Btn>
        </div>
        <Readout>
          « découvertes » au seuil α : <b>{disc}</b> ; avec Bonferroni : <b>{discB}</b><br />
          Toutes sont fausses : aucun des {m} effets n'existe.<br />
          P(au moins une fausse découverte) = 1 − (1 − α)<sup>m</sup> = <b>{pct(1 - (1 - alpha) ** m, 0)}</b>
          {tally.runs > 0 && <><br />Sur {tally.runs} relances : au moins une au seuil α {pct(tally.any / tally.runs, 0)}, avec Bonferroni {pct(tally.anyB / tally.runs, 1)}.</>}
        </Readout>
      </Controls>
    </div>
  );
}

/** Statistical tests: a permutation test, type I and II errors and power, multiple comparisons. */
export default function Tests() {
  const [tab, setTab] = useState<'perm' | 'power' | 'multi'>('perm');
  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <Seg value={tab} onChange={setTab} options={[['perm', 'Test par permutation'], ['power', 'Erreurs et puissance'], ['multi', 'Comparaisons multiples']]} />
      {tab === 'perm' ? <Permutation /> : tab === 'power' ? <Power /> : <Multiple />}
    </div>
  );
}
