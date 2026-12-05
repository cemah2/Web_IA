import { useMemo, useState } from 'react';
import { Btn, Check, Controls, Legend, Readout, Seg, Select, Slider, useCanvas, usePalette } from './ui';
import { Plot } from './plot';
import { useChallenge } from './challenge';

// ---------- the computation graphs of M18 ----------

type GNode = { id: string; name: string; op: string; ins: string[]; f: (a: number[]) => number; df: (a: number[]) => number[]; col: number; row: number };
type Input = { id: string; name: string; value: number; min: number; max: number; step: number };
type Formula = {
  key: string; title: string; formula: string; inputs: Input[]; nodes: GNode[]; outputs: string[];
  /** Exact partial derivatives written by hand, to measure the error of finite differences. */
  exact: (x: Record<string, number>) => Record<string, Record<string, number>>;
};

const TH0 = Math.PI / 6;
const FORMULAS: Formula[] = [
  {
    key: 'projectile', title: 'La hauteur d\'un projectile (ℝ³ → ℝ)', formula: 'y = v·t·sin θ − 5t²',
    inputs: [
      { id: 'v', name: 'v', value: 20, min: 5, max: 30, step: 1 },
      { id: 'th', name: 'θ', value: TH0, min: 0.1, max: 1.5, step: 0.01 },
      { id: 't', name: 't', value: 0.5, min: 0.1, max: 2, step: 0.05 },
    ],
    nodes: [
      { id: 'u2', name: 'u₂', op: 'v · t', ins: ['v', 't'], f: ([v, t]) => v * t, df: ([v, t]) => [t, v], col: 1, row: 0 },
      { id: 'u1', name: 'u₁', op: 'sin θ', ins: ['th'], f: ([a]) => Math.sin(a), df: ([a]) => [Math.cos(a)], col: 1, row: 1 },
      { id: 'u4', name: 'u₄', op: 't²', ins: ['t'], f: ([t]) => t * t, df: ([t]) => [2 * t], col: 1, row: 2 },
      { id: 'u3', name: 'u₃', op: 'u₂ · u₁', ins: ['u2', 'u1'], f: ([a, b]) => a * b, df: ([a, b]) => [b, a], col: 2, row: 0.5 },
      { id: 'u5', name: 'u₅', op: '5 u₄', ins: ['u4'], f: ([a]) => 5 * a, df: () => [5], col: 2, row: 2 },
      { id: 'y', name: 'y', op: 'u₃ − u₅', ins: ['u3', 'u5'], f: ([a, b]) => a - b, df: () => [1, -1], col: 3, row: 1.25 },
    ],
    outputs: ['y'],
    exact: ({ v, th, t }) => ({ y: { v: t * Math.sin(th), th: v * t * Math.cos(th), t: v * Math.sin(th) - 10 * t } }),
  },
  {
    key: 'dual', title: 'Une fonction d\'une variable (ℝ → ℝ)', formula: 'y = x² + 1/x',
    inputs: [{ id: 'x', name: 'x', value: 2, min: 0.2, max: 4, step: 0.1 }],
    nodes: [
      { id: 'u1', name: 'u₁', op: 'x²', ins: ['x'], f: ([x]) => x * x, df: ([x]) => [2 * x], col: 1, row: 0.4 },
      { id: 'u2', name: 'u₂', op: '1 / x', ins: ['x'], f: ([x]) => 1 / x, df: ([x]) => [-1 / (x * x)], col: 1, row: 1.6 },
      { id: 'y', name: 'y', op: 'u₁ + u₂', ins: ['u1', 'u2'], f: ([a, b]) => a + b, df: () => [1, 1], col: 2, row: 1 },
    ],
    outputs: ['y'],
    exact: ({ x }) => ({ y: { x: 2 * x - 1 / (x * x) } }),
  },
  {
    key: 'trajectoire', title: 'Une trajectoire en trois instants (ℝ → ℝ³)', formula: 'y_k = v·t_k·sin(π/6) − 5t_k², t_k = 0,5 ; 1 ; 1,5',
    inputs: [{ id: 'v', name: 'v', value: 20, min: 5, max: 30, step: 1 }],
    nodes: [
      { id: 'u1', name: 'u₁', op: 'v · sin(π/6)', ins: ['v'], f: ([v]) => v * Math.sin(TH0), df: () => [Math.sin(TH0)], col: 1, row: 1 },
      { id: 'y1', name: 'y₁', op: '0,5 u₁ − 1,25', ins: ['u1'], f: ([a]) => 0.5 * a - 1.25, df: () => [0.5], col: 2, row: 0 },
      { id: 'y2', name: 'y₂', op: 'u₁ − 5', ins: ['u1'], f: ([a]) => a - 5, df: () => [1], col: 2, row: 1 },
      { id: 'y3', name: 'y₃', op: '1,5 u₁ − 11,25', ins: ['u1'], f: ([a]) => 1.5 * a - 11.25, df: () => [1.5], col: 2, row: 2 },
    ],
    outputs: ['y1', 'y2', 'y3'],
    exact: () => ({ y1: { v: 0.25 }, y2: { v: 0.5 }, y3: { v: 0.75 } }),
  },
];

/** Short decimal display: 8,6603 ; 0,25 ; 20. */
const num = (x: number) => {
  if (!Number.isFinite(x)) return '—';
  if (Object.is(x, -0) || Math.abs(x) < 1e-12) return '0';
  const s = Math.abs(x) >= 1e4 || Math.abs(x) < 1e-3 ? x.toExponential(2) : String(Number(x.toPrecision(5)));
  return s.replace('.', ',').replace('-', '−');
};

function evaluate(F: Formula, x: Record<string, number>) {
  const val: Record<string, number> = { ...x };
  for (const n of F.nodes) val[n.id] = n.f(n.ins.map((i) => val[i]));
  return val;
}

/** Forward mode: the tangents after the first k nodes, with the seed on input `seed`. */
function forward(F: Formula, val: Record<string, number>, seed: string, k: number) {
  const dot: Record<string, number> = {};
  for (const i of F.inputs) dot[i.id] = i.id === seed ? 1 : 0;
  for (const n of F.nodes.slice(0, k)) {
    const d = n.df(n.ins.map((i) => val[i]));
    dot[n.id] = n.ins.reduce((s, u, j) => s + d[j] * dot[u], 0);
  }
  return dot;
}

/** Reverse mode: the adjoints after the first k steps (nodes taken from the output back), seed on output `seed`. */
function reverse(F: Formula, val: Record<string, number>, seed: string, k: number, overwrite: boolean) {
  const bar: Record<string, number> = {};
  const contrib: Record<string, number> = {};
  for (const o of F.outputs) bar[o] = o === seed ? 1 : 0;
  const order = [...F.nodes].reverse();
  for (const w of order.slice(0, k)) {
    const d = w.df(w.ins.map((i) => val[i]));
    w.ins.forEach((u, j) => {
      const c = (bar[w.id] ?? 0) * d[j];
      bar[u] = overwrite ? c : (bar[u] ?? 0) + c;
      contrib[u] = (contrib[u] ?? 0) + 1;
    });
  }
  return { bar, contrib, order };
}

// ---------- the lab ----------

type Cell = { v: number; by: 'direct' | 'inverse' };

export default function ModesAutodiff() {
  const pal = usePalette();
  const [fk, setFk] = useState('projectile');
  const F = FORMULAS.find((f) => f.key === fk)!;
  const [x, setX] = useState<Record<string, number>>(() => Object.fromEntries(F.inputs.map((i) => [i.id, i.value])));
  const [mode, setMode] = useState<'direct' | 'inverse'>('direct');
  const [seedIn, setSeedIn] = useState(F.inputs[F.inputs.length - 1].id);
  const [seedOut, setSeedOut] = useState(F.outputs[0]);
  const [k, setK] = useState(0);
  const [bug, setBug] = useState(false);
  const [J, setJ] = useState<Record<string, Cell>>({});
  const [passes, setPasses] = useState({ direct: 0, inverse: 0 });
  const [bugRun, setBugRun] = useState(false);
  const [fdIn, setFdIn] = useState(F.inputs.length > 1 ? 'th' : F.inputs[0].id);
  const [logH, setLogH] = useState(-4);

  const val = useMemo(() => evaluate(F, x), [F, x]);
  const nSteps = F.nodes.length;
  const dot = useMemo(() => forward(F, val, seedIn, mode === 'direct' ? k : 0), [F, val, seedIn, k, mode]);
  const rev = useMemo(() => reverse(F, val, seedOut, mode === 'inverse' ? k : 0, bug), [F, val, seedOut, k, mode, bug]);
  const exactJ = useMemo(() => F.exact(x), [F, x]);
  const done = k >= nSteps;

  const choose = (key: string) => {
    const nf = FORMULAS.find((f) => f.key === key)!;
    setFk(key); setX(Object.fromEntries(nf.inputs.map((i) => [i.id, i.value])));
    setSeedIn(nf.inputs[nf.inputs.length - 1].id); setSeedOut(nf.outputs[0]);
    setFdIn(nf.inputs.length > 1 ? 'th' : nf.inputs[0].id);
    setK(0); setJ({}); setPasses({ direct: 0, inverse: 0 });
  };
  const restartPass = () => setK(0);
  const clearAll = () => { setK(0); setJ({}); setPasses({ direct: 0, inverse: 0 }); };

  // a finished pass writes a column (direct) or a row (inverse) of the Jacobian
  const finish = () => {
    if (mode === 'direct') {
      const d = forward(F, val, seedIn, nSteps);
      setJ((o) => ({ ...o, ...Object.fromEntries(F.outputs.map((out) => [`${out}|${seedIn}`, { v: d[out], by: 'direct' as const }])) }));
      setPasses((p) => ({ ...p, direct: p.direct + 1 }));
    } else {
      const r = reverse(F, val, seedOut, nSteps, bug);
      setJ((o) => ({ ...o, ...Object.fromEntries(F.inputs.map((i) => [`${seedOut}|${i.id}`, { v: r.bar[i.id] ?? 0, by: 'inverse' as const }])) }));
      setPasses((p) => ({ ...p, inverse: p.inverse + 1 }));
      if (bug && F.key === 'projectile') setBugRun(true);
    }
  };
  const step = () => { if (k >= nSteps) return; const nk = k + 1; setK(nk); if (nk === nSteps) finish(); };
  const whole = () => { if (k >= nSteps) return; setK(nSteps); finish(); };
  const nextPass = (fn: () => void) => { fn(); setK(0); };

  // ---------- challenges ----------
  const cells = F.outputs.flatMap((o) => F.inputs.map((i) => J[`${o}|${i.id}`]));
  const full = cells.every(Boolean);
  const allBy = (by: string) => full && cells.every((c) => c!.by === by);
  useChallenge('trois-passes', F.key === 'projectile' && allBy('direct'));
  useChallenge('une-passe', F.key === 'projectile' && allBy('inverse') && passes.inverse === 1 && !bug);
  useChallenge('accumuler', bugRun);
  useChallenge('trajectoire', F.key === 'trajectoire' && full && passes.direct + passes.inverse === 1);

  // ---------- graph layout ----------
  const colW = 200, rowH = 112, bw = 140, bh = 66;
  const maxCol = Math.max(...F.nodes.map((n) => n.col));
  const top = 96; // room for the caption above the graph
  const W = (maxCol + 1) * colW, H = 2 * rowH + top + 50;
  const pos: Record<string, [number, number]> = {};
  F.inputs.forEach((i, j) => { pos[i.id] = [colW / 2, F.inputs.length === 1 ? rowH * 1 + top : rowH * j + top]; });
  for (const n of F.nodes) pos[n.id] = [n.col * colW + colW / 2, n.row * rowH + top];
  const order = mode === 'direct' ? F.nodes : rev.order;
  const active = !done && k > 0 ? order[k - 1] : null; // the step just done
  const doneSet = new Set(order.slice(0, k).map((n) => n.id));
  const nameOf = (id: string) => F.inputs.find((i) => i.id === id)?.name ?? F.nodes.find((n) => n.id === id)?.name ?? id;
  // consumers of each node, to know when an adjoint is complete
  const consumers: Record<string, string[]> = {};
  for (const n of F.nodes) for (const u of n.ins) (consumers[u] ||= []).push(n.id);
  const blue = 'var(--blue)', orange = 'var(--orange)';
  const accent = mode === 'direct' ? blue : orange;

  const edgeActive = (from: string, to: string) => {
    if (!active) return false;
    return mode === 'direct' ? active.id === to : active.id === to; // forward: the edges into the node; reverse: the same edges, walked back
  };

  const nodeText = (id: string, isInput: boolean) => {
    const v = val[id];
    if (mode === 'direct') {
      const known = isInput || doneSet.has(id);
      return known ? `${num(v)} + ${num(dot[id] ?? 0)} ε` : `${num(v)} + ? ε`;
    }
    const b = rev.bar[id];
    const complete = F.outputs.includes(id) || (consumers[id] ?? []).every((c) => doneSet.has(c));
    if (b === undefined) return 'ū = ?';
    return `ū = ${num(b)}${complete ? '' : ' …'}`;
  };

  // ---------- finite differences ----------
  const fdChart = useCanvas((ctx, w, h) => {
    if (!pal.stage) return;
    const out = F.outputs[0];
    const f = (dx: number) => evaluate(F, { ...x, [fdIn]: x[fdIn] + dx })[out];
    const exact = exactJ[out][fdIn];
    const dual = forward(F, val, fdIn, nSteps)[out];
    const floor = -17;
    const lg = (e: number) => (e > 0 ? Math.max(floor, Math.log10(e)) : floor);
    const xs: number[] = [], fwd: number[] = [], cen: number[] = [];
    for (let k2 = -16; k2 <= 0.001; k2 += 0.125) {
      const hh = 10 ** k2;
      xs.push(k2);
      fwd.push(lg(Math.abs((f(hh) - f(0)) / hh - exact)));
      cen.push(lg(Math.abs((f(hh) - f(-hh)) / (2 * hh) - exact)));
    }
    const p = new Plot(ctx, w, h, pal, [-16, 0], [floor, 2], [46, 12, w < 420 ? 72 : 52, 30]);
    p.clear(pal.paper);
    p.axes({ xt: [-16, -12, -8, -4, 0], yt: [-16, -12, -8, -4, 0], dx: 0, dy: 0 });
    // tick labels as powers of ten
    ctx.fillStyle = pal.ink3; ctx.font = '11px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText('pas h (10^…)', w - 12, h - 32);
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText('erreur (10^…)', 4, p.t - 4);
    p.line(xs, fwd, pal.blue, 2);
    p.line(xs, cen, pal.violet, 2);
    p.hline(lg(Math.abs(dual - exact)), pal.aqua, 2.5);
    p.text(Math.abs(dual - exact) > 0 ? 'duaux : un arrondi près' : 'duaux : erreur nulle', -15.6, lg(Math.abs(dual - exact)) + 0.6, pal.ink2, 'left', 'bottom', 11.5);
    p.vline(logH, pal.ink3, 1, [4, 4]);
    const hh = 10 ** logH;
    p.dot(logH, lg(Math.abs((f(hh) - f(0)) / hh - exact)), pal.blue, 4.5);
    p.dot(logH, lg(Math.abs((f(hh) - f(-hh)) / (2 * hh) - exact)), pal.violet, 4.5);
  }, [F, x, fdIn, logH, pal]);

  const fdOut = F.outputs[0];
  const fF = (dx: number) => evaluate(F, { ...x, [fdIn]: x[fdIn] + dx })[fdOut];
  const hNow = 10 ** logH;
  const fwdNow = (fF(hNow) - fF(0)) / hNow, cenNow = (fF(hNow) - fF(-hNow)) / (2 * hNow);
  const exNow = exactJ[fdOut][fdIn], dualNow = forward(F, val, fdIn, nSteps)[fdOut];

  // ---------- cost ----------
  const [nIn, setNIn] = useState(1000);
  const [mOut, setMOut] = useState(1);

  const seedLabel = mode === 'direct'
    ? <>graine : <b>{nameOf(seedIn) + '\u0307'} = 1</b>{F.inputs.length > 1 ? ', les autres entrées à 0' : ''}</>
    : <>graine : <b>{nameOf(seedOut) + '\u0304'} = 1</b>{F.outputs.length > 1 ? ', les autres sorties à 0' : ''}</>;

  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem', minWidth: 0 }}>
        <div className="lab-stage" style={{ height: 'auto', minHeight: 0, background: 'var(--paper)', overflowX: 'auto' }}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', width: '100%', minWidth: 560, height: 'auto' }} role="img"
            aria-label={`Graphe de calcul de ${F.formula}, en mode ${mode === 'direct' ? 'direct' : 'inverse'}, après ${k} étape${k > 1 ? 's' : ''} sur ${nSteps}`}>
            <defs>
              <marker id="ad-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--ink-3)" /></marker>
              <marker id="ad-arrow-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill={accent} /></marker>
            </defs>
            {F.nodes.flatMap((n) => n.ins.map((u, j) => {
              const [x0, y0] = pos[u], [x1, y1] = pos[n.id];
              const ax = x0 + bw / 2, bx = x1 - bw / 2, mx = (ax + bx) / 2;
              const on = edgeActive(u, n.id);
              const d = n.df(n.ins.map((i) => val[i]))[j];
              const lx = ax + (bx - ax) * 0.5, ly = y0 + (y1 - y0) * 0.5;
              const reverseDir = mode === 'inverse' && on;
              return (
                <g key={`${u}-${n.id}`}>
                  <path d={reverseDir ? `M${bx} ${y1} C${mx} ${y1} ${mx} ${y0} ${ax} ${y0}` : `M${ax} ${y0} C${mx} ${y0} ${mx} ${y1} ${bx} ${y1}`}
                    fill="none" stroke={on ? accent : 'var(--rule-2)'} strokeWidth={on ? 3 : 1.6} markerEnd={`url(#${on ? 'ad-arrow-on' : 'ad-arrow'})`} />
                  <rect x={lx - (6 + 3.8 * num(d).length)} y={ly - 11} width={12 + 7.6 * num(d).length} height={22} rx={5} fill="var(--paper)" stroke={on ? accent : 'none'} />
                  <text x={lx} y={ly + 4.5} textAnchor="middle" fontSize="13" fill={on ? 'var(--ink)' : 'var(--ink-2)'} fontWeight={on ? 700 : 400}>{num(d)}</text>
                </g>
              );
            }))}
            {[...F.inputs.map((i) => ({ id: i.id, name: i.name, op: 'entrée', isInput: true })), ...F.nodes.map((n) => ({ id: n.id, name: n.name, op: n.op, isInput: false }))].map((n) => {
              const [cx, cy] = pos[n.id];
              const isOut = F.outputs.includes(n.id);
              const on = active?.id === n.id || (mode === 'direct' && n.isInput && n.id === seedIn) || (mode === 'inverse' && isOut && n.id === seedOut);
              const reached = mode === 'direct' ? n.isInput || doneSet.has(n.id) : rev.bar[n.id] !== undefined;
              const wrong = mode === 'inverse' && done && n.isInput && bug && F.key === 'projectile' && n.id === 't';
              return (
                <g key={n.id}>
                  <rect x={cx - bw / 2} y={cy - bh / 2} width={bw} height={bh} rx={10}
                    fill={reached ? (mode === 'direct' ? 'color-mix(in srgb, var(--blue) 10%, var(--paper))' : 'color-mix(in srgb, var(--orange) 12%, var(--paper))') : 'var(--paper-2)'}
                    stroke={wrong ? 'var(--bad)' : on ? accent : isOut ? 'var(--ink-2)' : 'var(--rule-2)'} strokeWidth={on || wrong ? 3 : isOut ? 2 : 1.4} />
                  <text x={cx} y={cy - 12} textAnchor="middle" fontSize="13.5" fill="var(--ink)"><tspan fontWeight="700">{n.name}</tspan>{n.isInput ? '' : ` = ${n.op}`}</text>
                  <text x={cx} y={cy + 6} textAnchor="middle" fontSize="12.5" fill="var(--ink-2)">valeur {num(val[n.id])}</text>
                  <text x={cx} y={cy + 24} textAnchor="middle" fontSize="13" fontWeight="700" fill={reached ? (mode === 'direct' ? 'var(--blue)' : 'var(--orange)') : 'var(--ink-3)'}>{nodeText(n.id, n.isInput)}</text>
                </g>
              );
            })}
          </svg>
          <div className="stage-overlay">{mode === 'direct' ? 'Mode direct : chaque nœud porte un nombre dual valeur + tangente ε' : 'Mode inverse : les adjoints ū = ∂(sortie)/∂u remontent le graphe'}</div>
        </div>
        <div className="ad-under">
          <div className="lab-stage" style={{ height: 250, minHeight: 0, background: 'var(--paper)' }}>
            <canvas ref={fdChart} style={{ width: '100%', height: '100%', display: 'block' }}
              aria-label="Erreur des différences finies selon le pas h, en échelle logarithmique, comparée aux nombres duaux" />
            <div className="stage-overlay"><Legend items={[[pal.blue, 'différence avant'], [pal.violet, 'différence centrée'], [pal.aqua, 'nombres duaux']]} /></div>
          </div>
          <div className="ad-fd">
            <h3 style={{ marginTop: 0 }}>Différences finies contre nombres duaux</h3>
            {F.inputs.length > 1 && <Seg label="Dérivée étudiée" value={fdIn} options={F.inputs.map((i) => [i.id, `∂${nameOf(fdOut)}/∂${i.name}`] as [string, string])} onChange={setFdIn} />}
            <Slider label="Pas h" value={logH} min={-16} max={0} step={0.25} onChange={setLogH} format={(v) => `10^${num(v)}`} />
            <Readout>
              exacte : <b>{exNow.toPrecision(10).replace('.', ',')}</b><br />
              avant : <b>{fwdNow.toPrecision(10).replace('.', ',')}</b><br />
              centrée : <b>{cenNow.toPrecision(10).replace('.', ',')}</b><br />
              duale : <b>{dualNow.toPrecision(10).replace('.', ',')}</b>
            </Readout>
          </div>
        </div>
        <style>{`.ad-under{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:.8rem}@media (max-width:760px){.ad-under{grid-template-columns:1fr}}`}</style>
      </div>
      <Controls>
        <Select label="Calcul" value={fk} options={FORMULAS.map((f) => [f.key, f.title] as [string, string])} onChange={choose} />
        <p className="small" style={{ margin: '-.2rem 0 .2rem' }}><b>{F.formula}</b></p>
        <Seg label="Mode" value={mode} options={[['direct', 'direct'], ['inverse', 'inverse']]} onChange={(m) => { setMode(m); setK(0); }} />
        {mode === 'direct'
          ? F.inputs.length > 1 && <Seg label="Graine sur l'entrée" value={seedIn} options={F.inputs.map((i) => [i.id, i.name] as [string, string])} onChange={(v) => { setSeedIn(v); setK(0); }} />
          : F.outputs.length > 1 && <Seg label="Graine sur la sortie" value={seedOut} options={F.outputs.map((o) => [o, nameOf(o)] as [string, string])} onChange={(v) => { setSeedOut(v); setK(0); }} />}
        <p className="small muted" style={{ margin: 0 }}>{seedLabel}</p>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {!done ? <>
            <Btn primary onClick={step}>Étape {k + 1} sur {nSteps}</Btn>
            <Btn onClick={whole}>Passe entière</Btn>
          </> : <Btn primary onClick={() => nextPass(() => {
            if (mode === 'direct') { const i = F.inputs.findIndex((q) => q.id === seedIn); setSeedIn(F.inputs[(i + 1) % F.inputs.length].id); }
            else { const i = F.outputs.indexOf(seedOut); setSeedOut(F.outputs[(i + 1) % F.outputs.length]); }
          })}>Passe suivante</Btn>}
          <Btn onClick={restartPass}>Recommencer la passe</Btn>
        </div>
        {mode === 'inverse' && <Check label="Erreur classique : écraser l'adjoint au lieu d'additionner les contributions" checked={bug} onChange={(v) => { setBug(v); setK(0); }} />}
        <h3>Jacobienne ({F.outputs.length} × {F.inputs.length})</h3>
        <div className="table-wrap">
          <table className="ad-j">
            <thead><tr><th></th>{F.inputs.map((i) => <th key={i.id}>∂/∂{i.name}</th>)}</tr></thead>
            <tbody>{F.outputs.map((o) => (
              <tr key={o}><th>{nameOf(o)}</th>{F.inputs.map((i) => {
                const c = J[`${o}|${i.id}`];
                const ok = c && Math.abs(c.v - exactJ[o][i.id]) < 1e-9 * (1 + Math.abs(exactJ[o][i.id]));
                return <td key={i.id} className={c ? `by-${c.by}` : ''}>{c ? <>{num(c.v)} {ok ? '✓' : <span style={{ color: 'var(--bad)' }}>✗ ({num(exactJ[o][i.id])})</span>}</> : '·'}</td>;
              })}</tr>
            ))}</tbody>
          </table>
        </div>
        <Readout>
          passes : <b>{passes.direct}</b> en mode direct, <b>{passes.inverse}</b> en mode inverse<br />
          une passe directe remplit une <b>colonne</b>, une passe inverse une <b>ligne</b>
        </Readout>
        <Btn onClick={clearAll}>Vider la jacobienne</Btn>
        <h3>Les valeurs</h3>
        {F.inputs.map((i) => (
          <Slider key={i.id} label={i.name} value={x[i.id]} min={i.min} max={i.max} step={i.step} onChange={(v) => { setX((o) => ({ ...o, [i.id]: v })); setK(0); setJ({}); setPasses({ direct: 0, inverse: 0 }); }} format={num} />
        ))}
        <h3>Combien de passes ?</h3>
        <Slider label="Entrées n" value={Math.log10(nIn)} min={0} max={6} step={0.1} onChange={(v) => setNIn(Math.round(10 ** v))} format={() => nIn.toLocaleString('fr-FR')} />
        <Slider label="Sorties m" value={Math.log10(mOut)} min={0} max={6} step={0.1} onChange={(v) => setMOut(Math.round(10 ** v))} format={() => mOut.toLocaleString('fr-FR')} />
        <Readout>
          jacobienne entière : <b>{nIn.toLocaleString('fr-FR')}</b> passe{nIn > 1 ? 's' : ''} directe{nIn > 1 ? 's' : ''} ou <b>{mOut.toLocaleString('fr-FR')}</b> passe{mOut > 1 ? 's' : ''} inverse{mOut > 1 ? 's' : ''}<br />
          {nIn === mOut ? 'autant de passes dans les deux modes' : <>le mode <b>{nIn < mOut ? 'direct' : 'inverse'}</b> fait {Math.round(Math.max(nIn, mOut) / Math.min(nIn, mOut)).toLocaleString('fr-FR')} fois moins de passes</>}
          {mOut === 1 && nIn > 1 ? <><br />un gradient : une seule passe inverse, mais il faut garder toute la passe avant en mémoire</> : null}
        </Readout>
        <style>{`.ad-j{border-collapse:collapse;font-size:.9rem;font-variant-numeric:tabular-nums}.ad-j th,.ad-j td{border:1px solid var(--rule);padding:.25rem .45rem;text-align:center}.ad-j td.by-direct{background:color-mix(in srgb,var(--blue) 14%,transparent)}.ad-j td.by-inverse{background:color-mix(in srgb,var(--orange) 16%,transparent)}`}</style>
      </Controls>
    </div>
  );
}
