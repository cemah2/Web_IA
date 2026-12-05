import { useEffect, useMemo, useRef, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Select, Slider, Stage, fr, rng, useCanvas, useLoop, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';
import { usePre } from './pre';

type Data = { species: string[]; columns: string[]; rows: number[][]; test: number[] };
const SP = ['Adélie', 'Chinstrap', 'Gentoo'];
const COLS = ['longueur du bec (mm)', 'épaisseur du bec (mm)', 'nageoire (mm)', 'masse (g)'];
const SHORT = ['bec', 'épaisseur du bec', 'nageoire', 'masse'];
const UNIT = ['mm', 'mm', 'mm', 'g'];
const RANGE: [number, number][] = [[31, 61], [12.5, 22], [170, 235], [2600, 6400]];
const fmtV = (f: number, v: number) => (f === 3 ? Math.round(v).toLocaleString('fr-FR') : fr(v, 1));
const spColor = (pal: any, s: number) => [pal.orange, pal.violet, pal.aqua][s];

function useSplit(d: Data | null) {
  return useMemo(() => {
    if (!d) return null;
    const test = new Set(d.test);
    const tr: number[][] = [], te: number[][] = [];
    d.rows.forEach((r, i) => (test.has(i) ? te : tr).push(r));
    return { tr, te };
  }, [d]);
}

/** Paint the plane by a classifier's answer, with the species colours. */
function paint(pl: Plot, pal: any, fx: number, fy: number, predict: (x: number, y: number) => number) {
  const res = 120, img = pl.ctx.createImageData(res, res);
  const cols = [0, 1, 2].map((s) => parseInt(spColor(pal, s).slice(1), 16));
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const x = pl.x0 + ((pl.x1 - pl.x0) * (i + 0.5)) / res, y = pl.y1 - ((pl.y1 - pl.y0) * (j + 0.5)) / res;
    const c = cols[predict(x, y)], q = (j * res + i) * 4;
    img.data[q] = (c >> 16) & 255; img.data[q + 1] = (c >> 8) & 255; img.data[q + 2] = c & 255; img.data[q + 3] = pal.dark ? 60 : 42;
  }
  const tmp = document.createElement('canvas'); tmp.width = res; tmp.height = res; tmp.getContext('2d')!.putImageData(img, 0, 0);
  pl.ctx.imageSmoothingEnabled = false;
  pl.ctx.drawImage(tmp, pl.l, pl.t, pl.W - pl.l - pl.r, pl.H - pl.t - pl.b);
}
function scatter(pl: Plot, pal: any, rows: number[][], fx: number, fy: number, hollow: boolean, wrong?: (r: number[]) => boolean) {
  for (const r of rows) {
    const x = r[fx + 1], y = r[fy + 1];
    if (wrong?.(r)) { pl.ctx.strokeStyle = pal.bad; pl.ctx.lineWidth = 2; pl.ctx.beginPath(); pl.ctx.arc(pl.X(x), pl.Y(y), 8, 0, 2 * Math.PI); pl.ctx.stroke(); }
    pl.dot(x, y, spColor(pal, r[0]), hollow ? 4.5 : 4, hollow ? undefined : pal.dark ? '#0008' : '#fff', hollow);
  }
}

type Rule = { f: 0 | 1; gt: boolean; s: number; sp: number }; // f: 0 = x-axis feature, 1 = y-axis feature

function Expert({ d }: { d: Data }) {
  const pal = usePalette();
  const split = useSplit(d)!;
  const [fx, setFx] = useState(0), [fy, setFy] = useState(3);
  const [rules, setRules] = useState<Rule[]>([{ f: 1, gt: true, s: 4700, sp: 2 }, { f: 0, gt: true, s: 45, sp: 1 }]);
  const [other, setOther] = useState(0);
  const [tested, setTested] = useState<number | null>(null);
  const geo = useRef<Plot | null>(null);
  const drag = useRef<number>(-1);
  const feat = (r: Rule) => (r.f === 0 ? fx : fy);
  const predict = (x: number, y: number) => {
    for (const r of rules) { const v = r.f === 0 ? x : y; if (r.gt ? v > r.s : v <= r.s) return r.sp; }
    return other;
  };
  const acc = (rows: number[][]) => rows.filter((r) => predict(r[fx + 1], r[fy + 1]) === r[0]).length / rows.length;
  const trAcc = acc(split.tr);
  useChallenge('regles95', trAcc >= 0.95);
  useEffect(() => setTested(null), [rules, other, fx, fy]);
  const ref = useCanvas((ctx, W, H) => {
    const pl = new Plot(ctx, W, H, pal, RANGE[fx], RANGE[fy], [54, 14, 12, 34]);
    geo.current = pl;
    pl.clear(); paint(pl, pal, fx, fy, predict);
    pl.axes({ xlabel: COLS[fx], ylabel: COLS[fy] });
    rules.forEach((r, i) => {
      if (r.f === 0) pl.vline(r.s, pal.ink, 2.2, i ? [7, 4] : []); else pl.hline(r.s, pal.ink, 2.2, i ? [7, 4] : []);
      const lx = r.f === 0 ? r.s : RANGE[fx][0], ly = r.f === 0 ? RANGE[fy][1] : r.s;
      pl.text(` règle ${i + 1} : ${SHORT[feat(r)]} ${r.gt ? '>' : '≤'} ${fmtV(feat(r), r.s)}`, lx, ly, pal.ink, 'left', r.f === 0 ? 'top' : 'bottom', 12, true);
    });
    scatter(pl, pal, split.tr, fx, fy, false, (r) => predict(r[fx + 1], r[fy + 1]) !== r[0]);
    if (tested !== null) scatter(pl, pal, split.te, fx, fy, true);
  }, [pal, rules, other, fx, fy, tested]);
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pl = geo.current; if (!pl) return;
    const b = e.currentTarget.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
    let best = -1, bd = 12;
    rules.forEach((r, i) => { const dd = r.f === 0 ? Math.abs(px - pl.X(r.s)) : Math.abs(py - pl.Y(r.s)); if (dd < bd) { bd = dd; best = i; } });
    drag.current = best;
    if (best >= 0) e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pl = geo.current, i = drag.current; if (!pl || i < 0) return;
    const b = e.currentTarget.getBoundingClientRect();
    const r = rules[i], f = feat(r);
    let v = r.f === 0 ? pl.invX(e.clientX - b.left) : pl.invY(e.clientY - b.top);
    v = Math.max(RANGE[f][0], Math.min(RANGE[f][1], v));
    v = f === 3 ? Math.round(v / 25) * 25 : Math.round(v * 2) / 2;
    setRules((rs) => rs.map((x, k) => (k === i ? { ...x, s: v } : x)));
  };
  const setRule = (i: number, p: Partial<Rule>) => setRules((rs) => rs.map((x, k) => {
    if (k !== i) return x;
    const n = { ...x, ...p };
    if (p.f !== undefined && p.f !== x.f) { const f = n.f === 0 ? fx : fy; n.s = (RANGE[f][0] + RANGE[f][1]) / 2; }
    return n;
  }));
  const changeAxis = (axis: 0 | 1, v: number) => {
    if (axis === 0) setFx(v); else setFy(v);
    setRules((rs) => rs.map((r) => (r.f === axis ? { ...r, s: Math.round((RANGE[v][0] + RANGE[v][1]) / 2) } : r)));
  };
  const spOpts = SP.map((s, i) => [String(i), s] as [string, string]);
  const featOpts = COLS.map((c, i) => [String(i), c] as [string, string]);
  return (
    <div className="lab-grid">
      <Stage height={500}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }} onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = -1)}
          aria-label="Les manchots d'entraînement et les régions de chaque règle" />
      </Stage>
      <Controls>
        <Select label="Axe horizontal" value={String(fx)} onChange={(v) => changeAxis(0, +v)} options={featOpts} />
        <Select label="Axe vertical" value={String(fy)} onChange={(v) => changeAxis(1, +v)} options={featOpts} />
        {rules.map((r, i) => (
          <div key={i} className="ctl" style={{ gap: '.35rem' }}>
            <span className="lbl"><b>{i === 0 ? 'Règle 1 : si' : 'Règle 2 : sinon, si'}</b></span>
            <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <select className="inline" value={r.f} onChange={(e) => setRule(i, { f: +e.target.value as 0 | 1 })} aria-label={`mesure de la règle ${i + 1}`}>
                <option value={0}>{SHORT[fx]}</option><option value={1}>{SHORT[fy]}</option>
              </select>
              <select className="inline" value={r.gt ? '>' : '≤'} onChange={(e) => setRule(i, { gt: e.target.value === '>' })} aria-label="comparaison"><option>&gt;</option><option>≤</option></select>
              <b>{fmtV(feat(r), r.s)} {UNIT[feat(r)]}</b> →
              <select className="inline" value={r.sp} onChange={(e) => setRule(i, { sp: +e.target.value })} aria-label="espèce">{spOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </div>
            <Slider label={`seuil de la règle ${i + 1}`} value={r.s} min={RANGE[feat(r)][0]} max={RANGE[feat(r)][1]} step={feat(r) === 3 ? 25 : 0.5} onChange={(v) => setRule(i, { s: v })} format={(v) => `${fmtV(feat(r), v)} ${UNIT[feat(r)]}`} />

          </div>
        ))}
        <Select label="Sinon" value={String(other)} onChange={(v) => setOther(+v)} options={spOpts} />
        <Legend items={[[pal.orange, 'Adélie'], [pal.violet, 'Chinstrap'], [pal.aqua, 'Gentoo'], [pal.bad, 'erreur (entraînement)']]} />
        <p className="small muted" style={{ margin: 0 }}>Fais glisser une ligne de seuil sur le graphique (ou son curseur), ou change la mesure, le sens et l'espèce de chaque règle.</p>
        <Readout>
          Entraînement ({split.tr.length} manchots) : <b>{fr(100 * trAcc, 1)} %</b> de bonnes réponses<br />
          {tested === null ? 'Le jeu de test (100 manchots) reste caché : règle tes seuils sur l\'entraînement seul.' : <>Test : <b>{fr(100 * tested, 1)} %</b>. Ce score ne vaut que si tes règles étaient fixées avant de le regarder.</>}
        </Readout>
        <Btn primary onClick={() => setTested(acc(split.te))} disabled={tested !== null}>Évaluer une fois sur le test</Btn>
        <Btn onClick={() => { setRules([{ f: 1, gt: true, s: 4700, sp: 2 }, { f: 0, gt: true, s: 45, sp: 1 }]); setOther(0); setFx(0); setFy(3); }}>Règles de la biologiste</Btn>
      </Controls>
    </div>
  );
}

type Node = { leaf: true; cls: number; n: number[] } | { leaf: false; f: number; s: number; l: Node; r: Node; n: number[] };
function grow(rows: number[][], fs: number[], depth: number, minLeaf: number): Node {
  const n = [0, 0, 0]; rows.forEach((r) => n[r[0]]++);
  const cls = n.indexOf(Math.max(...n));
  if (depth === 0 || Math.max(...n) === rows.length || rows.length < 2 * minLeaf) return { leaf: true, cls, n };
  const gini = (c: number[], t: number) => (t ? 1 - c.reduce((s, v) => s + (v / t) ** 2, 0) : 0);
  let best: { g: number; f: number; s: number } | null = null;
  for (const f of fs) {
    const sorted = rows.slice().sort((a, b) => a[f + 1] - b[f + 1]);
    const L = [0, 0, 0], R = n.slice();
    for (let i = 0; i < sorted.length - 1; i++) {
      L[sorted[i][0]]++; R[sorted[i][0]]--;
      const a = sorted[i][f + 1], b = sorted[i + 1][f + 1];
      if (a === b || i + 1 < minLeaf || sorted.length - i - 1 < minLeaf) continue;
      const g = ((i + 1) * gini(L, i + 1) + (sorted.length - i - 1) * gini(R, sorted.length - i - 1)) / sorted.length;
      if (!best || g < best.g - 1e-12) best = { g, f, s: (a + b) / 2 };
    }
  }
  if (!best) return { leaf: true, cls, n };
  const l = rows.filter((r) => r[best!.f + 1] <= best!.s), r = rows.filter((x) => x[best!.f + 1] > best!.s);
  return { leaf: false, f: best.f, s: best.s, n, l: grow(l, fs, depth - 1, minLeaf), r: grow(r, fs, depth - 1, minLeaf) };
}
const predictTree = (t: Node, v: number[]): number => (t.leaf ? t.cls : v[t.f] <= t.s ? predictTree(t.l, v) : predictTree(t.r, v));
function rulesText(t: Node, ind = ''): string[] {
  if (t.leaf) return [`${ind}→ ${SP[t.cls]} (${t.n.join(' / ')})`];
  return [`${ind}si ${SHORT[t.f]} ≤ ${fmtV(t.f, t.s)} ${UNIT[t.f]} :`, ...rulesText(t.l, ind + '   '), `${ind}sinon :`, ...rulesText(t.r, ind + '   ')];
}
const leaves = (t: Node): number => (t.leaf ? 1 : leaves(t.l) + leaves(t.r));

function Tree({ d }: { d: Data }) {
  const pal = usePalette();
  const split = useSplit(d)!;
  const [fx, setFx] = useState(0), [fy, setFy] = useState(3);
  const [depth, setDepth] = useState(2);
  const fs = [fx, fy];
  const curve = useMemo(() => Array.from({ length: 10 }, (_, k) => {
    const t = grow(split.tr, fs, k + 1, 1);
    const a = (rows: number[][]) => rows.filter((r) => predictTree(t, r.slice(1)) === r[0]).length / rows.length;
    return { t, tr: a(split.tr), te: a(split.te) };
  }), [split, fx, fy]);
  const cur = curve[depth - 1];
  useChallenge('arbre100', cur.tr >= 0.9999);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const wide = W > 640;
    const w1 = wide ? W * 0.64 : W, h1 = wide ? H : H * 0.64;
    const pl = new Plot(ctx, w1, h1, pal, RANGE[fx], RANGE[fy], [54, 10, 12, 34]);
    paint(pl, pal, fx, fy, (x, y) => { const v = [0, 0, 0, 0]; v[fx] = x; v[fy] = y; return predictTree(cur.t, v); });
    pl.axes({ xlabel: COLS[fx], ylabel: COLS[fy] });
    scatter(pl, pal, split.tr, fx, fy, false);
    scatter(pl, pal, split.te, fx, fy, true);
    ctx.save();
    if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const p2 = new Plot(ctx, wide ? W - w1 : W, wide ? H : H - h1, pal, [0.5, 10.5], [0.6, 1.01], [40, 10, 12, 30]);
    p2.axes({ xlabel: 'profondeur max', ylabel: 'accuracy', xt: [1, 2, 4, 6, 8, 10] });
    p2.line(curve.map((_, k) => k + 1), curve.map((c) => c.tr), pal.blue, 2.5);
    p2.line(curve.map((_, k) => k + 1), curve.map((c) => c.te), pal.orange, 2.5, [6, 4]);
    p2.vline(depth, pal.ink, 1.2);
    ctx.restore();
  }, [pal, curve, depth, fx, fy]);
  const featOpts = COLS.map((c, i) => [String(i), c] as [string, string]);
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height={470}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Régions d'un arbre de décision et accuracy selon la profondeur" /></Stage>
        <pre className="readout" style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '.85rem', maxHeight: '16rem', overflow: 'auto' }}>{rulesText(cur.t).join('\n')}</pre>
      </div>
      <Controls>
        <Select label="Axe horizontal" value={String(fx)} onChange={(v) => setFx(+v)} options={featOpts} />
        <Select label="Axe vertical" value={String(fy)} onChange={(v) => setFy(+v)} options={featOpts} />
        <Slider label="Profondeur maximale (hyperparamètre)" value={depth} min={1} max={10} step={1} onChange={(v) => setDepth(Math.round(v))} format={(v) => String(v)} />
        <Legend items={[[pal.blue, 'entraînement'], [pal.orange, 'test', 'dash']]} />
        <Readout>
          {leaves(cur.t)} feuilles ; entraînement <b>{fr(100 * cur.tr, 1)} %</b>, test <b>{fr(100 * cur.te, 1)} %</b><br />
          Les seuils sont des <b>paramètres</b> : l'arbre les apprend. La profondeur est un <b>hyperparamètre</b> : c'est toi qui la fixes. Pour la choisir proprement, on regarde un jeu de validation, pas le test.
        </Readout>
        <p className="small muted">Points pleins : entraînement ; points creux : test. Entre parenthèses : manchots d'entraînement de chaque espèce dans la feuille.</p>
      </Controls>
    </div>
  );
}

function Loop() {
  const pal = usePalette();
  const [seed, setSeed] = useState(5);
  const data = useMemo(() => { const r = rng(seed); return Array.from({ length: 50 }, () => { const x = r.u() * 6 - 3; return [x, 2 * x + 1 + r.n()]; }); }, [seed]);
  const [lgEta, setLgEta] = useState(-2);
  const eta = 10 ** lgEta;
  const st = useRef({ w: 0, b: 0, i: 0, epoch: 0, losses: [] as number[], last: null as null | { x: number; y: number; yh: number; w0: number; b0: number } });
  const [, setTick] = useState(0);
  const [running, setRunning] = useState(false);
  const mse = (w: number, b: number) => data.reduce((s, [x, y]) => s + (w * x + b - y) ** 2, 0) / data.length;
  const reset = () => { st.current = { w: 0, b: 0, i: 0, epoch: 0, losses: [mse(0, 0)], last: null }; setTick((t) => t + 1); };
  useEffect(() => { reset(); setRunning(false); }, [data, lgEta]);
  const one = () => {
    const s = st.current;
    if (!Number.isFinite(s.w) || Math.abs(s.w) > 1e12) return;
    const [x, y] = data[s.i];
    const yh = s.w * x + s.b;
    s.last = { x, y, yh, w0: s.w, b0: s.b };
    s.w += eta * (y - yh) * x; s.b += eta * (y - yh);
    s.i++;
    if (s.i === data.length) { s.i = 0; s.epoch++; s.losses.push(mse(s.w, s.b)); }
  };
  const many = (m: number) => { for (let k = 0; k < m; k++) one(); setTick((t) => t + 1); };
  useLoop(running, () => { many(1); if (st.current.epoch >= 40) setRunning(false); });
  const s = st.current;
  const exploded = !Number.isFinite(s.w) || Math.abs(s.w) > 1e6;
  useChallenge('explosion', exploded);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const wide = W > 640;
    const w1 = wide ? W * 0.56 : W, h1 = wide ? H : H * 0.56;
    const pl = new Plot(ctx, w1, h1, pal, [-3.2, 3.2], [-8, 10], [36, 10, 12, 28]);
    pl.axes({ xlabel: 'x', ylabel: 'y' });
    pl.fn((x) => 2 * x + 1, pal.ink3, 1.2, [6, 4]);
    data.forEach(([x, y]) => pl.dot(x, y, pal.ink3, 3.5));
    if (Number.isFinite(s.w)) pl.fn((x) => s.w * x + s.b, pal.orange, 3);
    if (s.last) {
      const L = s.last;
      pl.ctx.strokeStyle = pal.bad; pl.ctx.lineWidth = 2; pl.ctx.beginPath(); pl.ctx.moveTo(pl.X(L.x), pl.Y(L.y)); pl.ctx.lineTo(pl.X(L.x), pl.Y(Math.max(-9, Math.min(11, L.yh)))); pl.ctx.stroke();
      pl.dot(L.x, L.y, pal.blue, 6, '#fff');
    }
    ctx.save();
    if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const lg = s.losses.map((v) => Math.log10(Math.max(1e-3, Math.min(1e12, v))));
    const p2 = new Plot(ctx, wide ? W - w1 : W, wide ? H : H - h1, pal, [0, Math.max(10, s.losses.length)], [Math.min(-0.2, ...lg) - 0.1, Math.max(2, ...lg) + 0.2], [40, 10, 12, 28]);
    p2.axes({ xlabel: 'epoch', ylabel: 'log₁₀ loss (MSE)' });
    p2.line(lg.map((_, i) => i), lg, pal.blue, 2.5);
    lg.forEach((v, i) => p2.dot(i, v, pal.blue, 3));
    ctx.restore();
  }, [pal, data, s.w, s.b, s.i, s.epoch]);
  const L = s.last;
  return (
    <div className="lab-grid">
      <Stage height={450}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Une droite qui apprend échantillon par échantillon, et sa loss" /></Stage>
      <Controls>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <Btn onClick={() => many(1)}>Un échantillon</Btn>
          <Btn onClick={() => many(data.length - s.i)}>Une epoch</Btn>
          <Btn primary onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Lecture'}</Btn>
          <Btn onClick={() => { setRunning(false); reset(); }}>Repartir de w = b = 0</Btn>
        </div>
        <Slider label="learning rate η" value={lgEta} min={-3.3} max={-0.2} step={0.01} onChange={setLgEta} format={() => fr(eta, eta < 0.01 ? 4 : 3)} />
        <Btn onClick={() => setSeed((x) => x + 1)}>Autres données</Btn>
        <Legend items={[[pal.orange, 'le modèle ŷ = w x + b'], [pal.ink3, 'y = 2x + 1 (qui a fait les données)', 'dash'], [pal.bad, 'erreur de l\'échantillon courant']]} />
        <Readout>
          epoch {s.epoch}, échantillon {s.i + 1} / {data.length}<br />
          w = <b>{exploded ? 'explosion' : fr(s.w, 3)}</b>, b = <b>{exploded ? '—' : fr(s.b, 3)}</b>, loss = {exploded ? '∞' : fr(mse(s.w, s.b), 3)}
          {L && !exploded && <><br />dernier pas : x = {fr(L.x, 2)}, y = {fr(L.y, 2)}<br />
            1. prédire : ŷ = {fr(L.w0, 3)} × {fr(L.x, 2)} + {fr(L.b0, 3)} = {fr(L.yh, 3)}<br />
            2. comparer : y − ŷ = {fr(L.y - L.yh, 3)}<br />
            3. corriger : w ← w + η (y − ŷ) x, b ← b + η (y − ŷ)</>}
        </Readout>
      </Controls>
    </div>
  );
}

/** Chapter 1: hand-written rules versus learned rules on the Palmer penguins, and the training loop of a line. */
export default function Regles() {
  const d = usePre<Data>('penguins');
  const [tab, setTab] = useState<'e' | 't' | 'l'>('e');
  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <Seg value={tab} onChange={setTab} options={[['e', 'Les règles de la biologiste'], ['t', 'Un arbre apprend ses règles'], ['l', 'La boucle d\'entraînement']]} />
      {tab === 'l' ? <Loop /> : !d ? <div className="lab-loading">Chargement des manchots…</div> : tab === 'e' ? <Expert d={d} /> : <Tree d={d} />}
    </div>
  );
}
