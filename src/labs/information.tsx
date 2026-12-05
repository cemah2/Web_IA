import { useEffect, useMemo, useRef, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, useCanvas, useGridKeys, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

type Unit = 'bits' | 'nats';
const LOG = (u: Unit) => (u === 'bits' ? Math.log2 : Math.log);
const LETTERS = 'ABCDEFGH';

const H = (p: number[], u: Unit) => -p.reduce((s, v) => s + (v > 0 ? v * LOG(u)(v) : 0), 0);
const CE = (p: number[], q: number[], u: Unit) => p.reduce((s, v, i) => (v > 0 ? s - v * (q[i] > 0 ? LOG(u)(q[i]) : -Infinity) : s), 0);
const KL = (p: number[], q: number[], u: Unit) => CE(p, q, u) - H(p, u);
const JS = (p: number[], q: number[], u: Unit) => { const m = p.map((v, i) => (v + q[i]) / 2); return (KL(p, m, u) + KL(q, m, u)) / 2; };

/** Huffman code lengths and words (outcomes of probability 0 get no word). */
function huffman(p: number[]): (string | null)[] {
  type N = { w: number; ids: number[]; order: number };
  let nodes: N[] = p.map((w, i) => ({ w, ids: [i], order: i })).filter((n) => n.w > 0);
  const code: (string | null)[] = p.map(() => null);
  if (nodes.length === 1) { code[nodes[0].ids[0]] = '0'; return code; }
  nodes.forEach((n) => (code[n.ids[0]] = ''));
  let k = p.length;
  while (nodes.length > 1) {
    nodes.sort((a, b) => a.w - b.w || a.order - b.order);
    const [a, b] = nodes.splice(0, 2);
    a.ids.forEach((i) => (code[i] = '0' + code[i]));
    b.ids.forEach((i) => (code[i] = '1' + code[i]));
    nodes.push({ w: a.w + b.w, ids: [...a.ids, ...b.ids], order: k++ });
  }
  return code;
}

const norm = (v: number[]) => { const s = v.reduce((a, b) => a + b, 0) || 1; return v.map((x) => x / s); };
/** Set component i to value v and rescale the others so that the sum stays 1. */
function setProb(p: number[], i: number, v: number) {
  v = Math.max(0, Math.min(1, v));
  const rest = p.reduce((s, x, j) => (j === i ? s : s + x), 0);
  return p.map((x, j) => (j === i ? v : rest > 1e-12 ? (x * (1 - v)) / rest : (1 - v) / (p.length - 1)));
}

const PRESETS: Record<string, (n: number) => [number[], number[]]> = {
  'p biaisée, q uniforme': (n) => [norm(Array.from({ length: n }, (_, i) => 2 ** -i)), Array(n).fill(1 / n)],
  'q = p': (n) => { const p = norm(Array.from({ length: n }, (_, i) => n - i)); return [p, p.slice()]; },
  'q oublie une issue': (n) => { const p = Array(n).fill(1 / n); const q = norm(p.map((_, i) => (i === n - 1 ? 0 : 1))); return [p, q]; },
  'p très sûre': (n) => [norm(Array.from({ length: n }, (_, i) => (i === 0 ? 20 : 1))), norm(Array.from({ length: n }, (_, i) => (i === n - 1 ? 20 : 1)))],
};

function EntropyTab({ unit }: { unit: Unit }) {
  const pal = usePalette();
  const [n, setN] = useState(4);
  const [pq, setPQ] = useState<[number[], number[]]>(() => PRESETS['p biaisée, q uniforme'](4));
  const [p, q] = pq;
  const drag = useRef<{ which: 0 | 1; i: number } | null>(null);
  const [sel, setSel] = useState(0);
  useEffect(() => { if (sel >= n) setSel(0); }, [n]);
  const geo = useRef<{ pl: Plot | null }>({ pl: null });
  const ymax = Math.max(0.55, Math.min(1, Math.max(...p, ...q) * 1.15));
  const v = useMemo(() => ({
    hp: H(p, unit), hq: H(q, unit), cepq: CE(p, q, unit), ceqp: CE(q, p, unit), klpq: KL(p, q, unit), klqp: KL(q, p, unit), js: JS(p, q, unit),
    max: LOG(unit)(n),
  }), [p, q, unit, n]);
  const codeP = useMemo(() => huffman(p), [p]);
  const codeQ = useMemo(() => huffman(q), [q]);
  const Lp = p.reduce((s, x, i) => s + (x > 0 ? x * (codeP[i]?.length ?? Infinity) : 0), 0);
  useChallenge('kl-infini', !Number.isFinite(v.klpq));
  useChallenge('huffman', n >= 3 && Math.abs(p.reduce((s, x, i) => s + (x > 0 ? x * (codeP[i]?.length ?? 0) : 0), 0) - H(p, 'bits')) < 1e-6);
  const Lpq = p.reduce((s, x, i) => s + (x > 0 ? x * (codeQ[i] == null ? Infinity : codeQ[i]!.length) : 0), 0);
  const ref = useCanvas((ctx, W, Hh) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, Hh);
    const wide = W > 640;
    const w1 = wide ? W * 0.52 : W, h1 = wide ? Hh : Hh * 0.55;
    const pl = new Plot(ctx, w1, h1, pal, [-0.6, n - 0.4], [0, ymax], [44, 10, 16, 30]);
    geo.current.pl = pl;
    pl.axes({ xt: [], ylabel: 'probabilité' });
    for (let i = 0; i < n; i++) {
      pl.bars([i - 0.19], [p[i]], 0.36, pal.blue, 0.9);
      pl.bars([i + 0.19], [q[i]], 0.36, pal.orange, 0.9);
      pl.text(LETTERS[i], i, -ymax * 0.045, pal.ink2, 'center', 'top', 13, true);
      if (p[i] > 0) pl.text(fr(p[i], 2), i - 0.19, p[i] + ymax * 0.02, pal.blue, 'center', 'bottom', 10.5);
      if (q[i] >= 0) pl.text(fr(q[i], 2), i + 0.19, q[i] + ymax * 0.02, pal.orange, 'center', 'bottom', 10.5);
    }
    pl.hline(1 / n, pal.ink3, 1, [3, 3]);
    // decomposition bars
    ctx.save();
    if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const W2 = wide ? W - w1 : W, H2 = wide ? Hh : Hh - h1;
    const finite = [v.cepq, v.ceqp, v.max * 1.2].filter(Number.isFinite);
    const top = Math.max(...finite) * 1.08;
    const rows: [string, [number, string][], number][] = [
      [`H(p, q) = H(p) + KL(p‖q)`, [[v.hp, pal.blue], [v.klpq, pal.orange]], v.cepq],
      [`H(q, p) = H(q) + KL(q‖p)`, [[v.hq, pal.orange], [v.klqp, pal.blue]], v.ceqp],
      ['JS(p, q), symétrique', [[v.js, pal.violet]], v.js],
    ];
    const left = 12, right = 16, bw = W2 - left - right;
    const X = (x: number) => left + (Math.min(x, top) / top) * bw;
    ctx.font = '12px "Atkinson Hyperlegible Next", system-ui, sans-serif';
    const rowH = Math.min(70, (H2 - 40) / 3.4);
    rows.forEach(([label, parts, total], r) => {
      const y = 28 + r * rowH * 1.12;
      ctx.fillStyle = pal.ink2; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      ctx.fillText(label, left, y + 14);
      let x0 = 0;
      parts.forEach(([val, col], k) => {
        const a = X(x0), b = X(x0 + (Number.isFinite(val) ? val : top));
        ctx.fillStyle = col; ctx.globalAlpha = k === 0 ? 0.85 : 0.45;
        ctx.fillRect(a, y + 20, Math.max(0, b - a), rowH * 0.42);
        ctx.globalAlpha = 1;
        x0 += Number.isFinite(val) ? val : top;
      });
      ctx.fillStyle = pal.ink; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      ctx.fillText(Number.isFinite(total) ? `${fr(total, 3)} ${unit}` : '+∞', W2 - right, y + 20 + rowH * 0.42 + 3);
    });
    ctx.strokeStyle = pal.ink3; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(X(v.max), 30); ctx.lineTo(X(v.max), 28 + 3 * rowH * 1.12); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = pal.ink3; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(`log ${n} = ${fr(v.max, 2)}`, X(v.max), 28 + 3 * rowH * 1.12 + 2);
    ctx.restore();
  }, [pal, p, q, n, v, ymax, unit]);
  const pick = (e: React.PointerEvent<HTMLCanvasElement>, start: boolean) => {
    const pl = geo.current.pl; if (!pl) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = pl.invX(e.clientX - r.left), y = pl.invY(e.clientY - r.top);
    if (start) {
      const i = Math.round(x);
      if (i < 0 || i >= n || Math.abs(x - i) > 0.42 || e.clientX - r.left > pl.W) { drag.current = null; return; }
      drag.current = { which: x < i ? 0 : 1, i };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const d = drag.current; if (!d) return;
    const val = y < 0.006 ? 0 : y;
    setPQ(([a, b]) => (d.which === 0 ? [setProb(a, d.i, val), b] : [a, setProb(b, d.i, val)]));
  };
  const changeN = (m: number) => { setN(m); setPQ(PRESETS['p biaisée, q uniforme'](m)); };
  const bits = (x: number) => (Number.isFinite(x) ? fr(x, 3) : '+∞');
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height={430}>
          <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none', cursor: 'ns-resize' }}
            onPointerDown={(e) => pick(e, true)} onPointerMove={(e) => drag.current && pick(e, false)} onPointerUp={() => (drag.current = null)}
            aria-label="Deux distributions p et q, et la décomposition de la cross-entropy" />
        </Stage>
        <div className="table-wrap">
          <table className="small" style={{ width: '100%' }}>
            <thead><tr><th>issue</th><th>p(x)</th><th>−log₂ p(x)</th><th>code de Huffman pour p</th><th>q(x)</th><th>code fait pour q</th></tr></thead>
            <tbody>{p.map((x, i) => (
              <tr key={i}><td><b>{LETTERS[i]}</b></td><td>{fr(x, 3)}</td><td>{x > 0 ? fr(-Math.log2(x), 2) : '—'}</td>
                <td><code>{codeP[i] ?? '—'}</code></td><td>{fr(q[i], 3)}</td><td><code>{codeQ[i] ?? 'aucun'}</code></td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      <Controls>
        <p className="small muted" style={{ margin: 0 }}>Fais glisser le haut d'une barre bleue (p) ou orange (q) : les autres s'ajustent pour que la somme reste 1.</p>
        <Slider label="Nombre d'issues" value={n} min={2} max={8} step={1} onChange={(m) => changeN(Math.round(m))} format={(m) => String(m)} />
        <div className="seg">{Object.keys(PRESETS).map((k) => <button key={k} onClick={() => setPQ(PRESETS[k](n))}>{k}</button>)}</div>
        <details className="kbd-alt">
          <summary>Régler au clavier</summary>
          <Seg label="Issue" value={String(sel)} onChange={(v) => setSel(+v)} options={p.map((_, i) => [String(i), LETTERS[i]] as [string, string])} />
          <Slider label={`p(${LETTERS[sel]})`} value={p[sel] ?? 0} min={0} max={1} step={0.01} onChange={(v) => setPQ(([a, b]) => [setProb(a, sel, v), b])} />
          <Slider label={`q(${LETTERS[sel]})`} value={q[sel] ?? 0} min={0} max={1} step={0.01} onChange={(v) => setPQ(([a, b]) => [a, setProb(b, sel, v)])} />
        </details>
        <Btn onClick={() => setPQ(([a, b]) => [b, a])}>Échanger p et q</Btn>
        <Legend items={[[pal.blue, 'p, la vraie loi des données'], [pal.orange, 'q, le modèle'], [pal.violet, 'Jensen-Shannon']]} />
        <Readout>
          H(p) = <b>{bits(v.hp)}</b>, H(q) = <b>{bits(v.hq)}</b> {unit}<br />
          KL(p‖q) = <b>{bits(v.klpq)}</b>, KL(q‖p) = <b>{bits(v.klqp)}</b><br />
          H(p, q) = <b>{bits(v.cepq)}</b> {unit}
        </Readout>
        <Readout>
          Code de Huffman pour p : <b>{fr(Lp, 3)}</b> bits par symbole en moyenne ; H(p) = {fr(H(p, 'bits'), 3)} ≤ L &lt; H(p) + 1.<br />
          Données de p avec le code fait pour q : <b>{Number.isFinite(Lpq) ? fr(Lpq, 3) : 'impossible'}</b> bits{Number.isFinite(Lpq) ? `, proche de H(p, q) = ${bits(CE(p, q, 'bits'))}` : ' : une issue de p n\'a pas de mot'}.
        </Readout>
      </Controls>
    </div>
  );
}

const JOINT: Record<string, () => number[][]> = {
  indépendantes: () => [[3, 2, 1, 1], [3, 2, 1, 1], [3, 2, 1, 1], [3, 2, 1, 1]],
  'Y = X': () => [[4, 0, 0, 0], [0, 3, 0, 0], [0, 0, 2, 0], [0, 0, 0, 1]],
  'Y = X ± 1': () => [[2, 1, 0, 0], [1, 2, 1, 0], [0, 1, 2, 1], [0, 0, 1, 2]],
  'Y = parité de X': () => [[1, 0, 1, 0], [0, 1, 0, 1], [1, 0, 1, 0], [0, 1, 0, 1]].map((r) => r.map((v) => v * 2)),
};

function MutualTab({ unit }: { unit: Unit }) {
  const pal = usePalette();
  const [M, setM] = useState<number[][]>(JOINT['Y = X ± 1']);
  const geo = useRef<{ x0: number; y0: number; c: number } | null>(null);
  const tot = M.flat().reduce((a, b) => a + b, 0) || 1;
  const P = M.map((r) => r.map((v) => v / tot));
  const px = P.map((r) => r.reduce((a, b) => a + b, 0));
  const py = P[0].map((_, j) => P.reduce((s, r) => s + r[j], 0));
  const hx = H(px, unit), hy = H(py, unit), hxy = H(P.flat(), unit);
  const I = Math.max(0, hx + hy - hxy);
  useChallenge('independance', I < 1e-6 && M.flat().some((x) => x !== M[0][0]));
  const keys = useGridKeys(4, 4, (i, j, e) => { const dec = e.key === '-' || e.key === 'Delete' || e.key === 'Backspace'; setM((m) => m.map((row, a) => row.map((v, b) => (a === i && b === j ? Math.max(0, v + (dec ? -1 : 1)) : v)))); });
  const ref = useCanvas((ctx, W, Hh) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, Hh);
    const wide = W > 640;
    const side = Math.min(wide ? W * 0.42 : W * 0.7, Hh * (wide ? 0.72 : 0.42));
    const c = side / 4, x0 = 46, y0 = 52;
    geo.current = { x0, y0, c };
    const mx = Math.max(...P.flat(), 1e-9);
    ctx.font = '12px "Atkinson Hyperlegible Next", system-ui, sans-serif';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const t = P[i][j] / mx;
      ctx.fillStyle = pal.blue; ctx.globalAlpha = 0.08 + 0.85 * t;
      ctx.fillRect(x0 + j * c + 1, y0 + i * c + 1, c - 2, c - 2);
      ctx.globalAlpha = 1;
      ctx.fillStyle = t > 0.55 ? '#fff' : pal.ink2; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(fr(P[i][j], 2), x0 + (j + 0.5) * c, y0 + (i + 0.5) * c);
    }
    ctx.fillStyle = pal.ink2;
    for (let k = 0; k < 4; k++) {
      ctx.textAlign = 'center'; ctx.fillText(`y${k + 1}`, x0 + (k + 0.5) * c, y0 - 12);
      ctx.textAlign = 'right'; ctx.fillText(`x${k + 1}`, x0 - 8, y0 + (k + 0.5) * c);
      // marginals
      ctx.fillStyle = pal.aqua; ctx.globalAlpha = 0.8;
      ctx.fillRect(x0 + 4 * c + 8, y0 + k * c + c * 0.2, px[k] * c * 2.2, c * 0.6);
      ctx.fillRect(x0 + k * c + c * 0.2, y0 + 4 * c + 8, c * 0.6, py[k] * c * 2.2);
      ctx.globalAlpha = 1; ctx.fillStyle = pal.ink2;
    }
    if (keys.cell) { ctx.strokeStyle = pal.magenta; ctx.lineWidth = 3; ctx.strokeRect(x0 + keys.cell[1] * c + 2, y0 + keys.cell[0] * c + 2, c - 4, c - 4); ctx.lineWidth = 1; }
    ctx.textAlign = 'left'; ctx.fillText('p(x)', x0 + 4 * c + 8, y0 - 12);
    ctx.fillText('p(y)', x0 + 4 * c + 8, y0 + 4 * c + 20);
    // MacKay's diagram
    const ox = wide ? W * 0.55 : 16, oy = wide ? 60 : y0 + 4 * c + 0.6 * c + 40, bw = (wide ? W * 0.42 : W - 32);
    const s = bw / Math.max(hxy, 1e-9);
    const bar = (y: number, a: number, b: number, col: string, alpha: number, label: string) => {
      ctx.fillStyle = col; ctx.globalAlpha = alpha; ctx.fillRect(ox + a * s, y, Math.max(0, (b - a) * s), 26); ctx.globalAlpha = 1;
      if ((b - a) * s > 46) { ctx.fillStyle = pal.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, ox + ((a + b) / 2) * s, y + 13); }
    };
    ctx.fillStyle = pal.ink2; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(`H(X, Y) = ${fr(hxy, 3)} ${unit}`, ox, oy - 4);
    bar(oy, 0, hxy, pal.ink3, 0.35, '');
    ctx.fillText(`H(X) = ${fr(hx, 3)}`, ox, oy + 58);
    bar(oy + 62, 0, hx - I, pal.blue, 0.5, 'H(X | Y)');
    bar(oy + 62, hx - I, hx, pal.violet, 0.85, 'I(X ; Y)');
    ctx.fillStyle = pal.ink2; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(`H(Y) = ${fr(hy, 3)}`, ox + (hx - I) * s, oy + 120);
    bar(oy + 124, hx - I, hx, pal.violet, 0.85, 'I(X ; Y)');
    bar(oy + 124, hx, hxy, pal.orange, 0.5, 'H(Y | X)');
  }, [pal, M, unit, keys.cell?.[0], keys.cell?.[1]]);
  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const g = geo.current; if (!g) return;
    const r = e.currentTarget.getBoundingClientRect();
    const j = Math.floor((e.clientX - r.left - g.x0) / g.c), i = Math.floor((e.clientY - r.top - g.y0) / g.c);
    if (i < 0 || i > 3 || j < 0 || j > 3) return;
    e.preventDefault();
    const dec = e.shiftKey || e.altKey || e.button === 2;
    setM((m) => m.map((row, a) => row.map((v, b) => (a === i && b === j ? Math.max(0, v + (dec ? -1 : 1)) : v))));
  };
  return (
    <div className="lab-grid">
      <Stage height={440}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} onClick={click} onContextMenu={click} {...keys.props}
          aria-label="Loi jointe de X et Y, et le diagramme des entropies. Au clavier : flèches pour choisir une case, + pour ajouter du poids, − pour en retirer." />
      </Stage>
      <Controls>
        <p className="small muted" style={{ margin: 0 }}>Clique une case pour lui ajouter du poids, Maj + clic (ou clic droit) pour en retirer. Au clavier : flèches, puis + ou −.</p>
        <div className="seg">{Object.keys(JOINT).map((k) => <button key={k} onClick={() => setM(JOINT[k]())}>{k}</button>)}</div>
        <Readout>
          I(X ; Y) = <b>{fr(I, 3)}</b> {unit}<br />
          H(X | Y) = {fr(hx - I, 3)}, H(Y | X) = {fr(hy - I, 3)}<br />
          {I < 1e-9 ? 'X et Y sont indépendantes : savoir X n\'apprend rien sur Y.' : `Connaître X fait gagner ${fr((100 * I) / Math.max(hy, 1e-9), 0)} % de l'incertitude sur Y.`}
        </Readout>
        <Legend items={[[pal.violet, 'information mutuelle'], [pal.blue, 'ce qui reste de X'], [pal.orange, 'ce qui reste de Y']]} />
      </Controls>
    </div>
  );
}

function BinaryTab({ unit }: { unit: Unit }) {
  const pal = usePalette();
  const [p, setP] = useState(0.2);
  const lg = LOG(unit);
  const h = (x: number) => (x <= 0 || x >= 1 ? 0 : -x * lg(x) - (1 - x) * lg(1 - x));
  const top = unit === 'bits' ? 1 : Math.log(2);
  const ref = useCanvas((ctx, W, Hh) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, Hh);
    const pl = new Plot(ctx, W, Hh, pal, [0, 1], [0, top * 4], [44, 14, 14, 30]);
    pl.axes({ xlabel: 'p', ylabel: unit });
    pl.fn((x) => -lg(x), pal.orange, 2, [6, 4], 400, [0.004, 1]);
    pl.fn(h, pal.blue, 3);
    pl.vline(p, pal.ink3, 1, [3, 3]);
    pl.dot(p, h(p), pal.blue, 6, '#fff');
    pl.dot(p, -lg(p), pal.orange, 5);
    pl.text(`surprise de « oui » : ${fr(-lg(p), 2)} ${unit}`, p + 0.015, Math.min(top * 3.8, -lg(p)), pal.orange, 'left', 'middle', 12);
    pl.text(`entropie h(p) = ${fr(h(p), 3)}`, p + 0.015, h(p) + top * 0.18, pal.blue, 'left', 'middle', 12);
  }, [pal, p, unit]);
  return (
    <div className="lab-grid">
      <Stage height={400}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Surprise et entropie d'une pièce" /></Stage>
      <Controls>
        <Slider label="Probabilité de « oui »" value={p} min={0.001} max={0.999} step={0.001} onChange={setP} format={(x) => fr(x, 3)} />
        <Legend items={[[pal.orange, '−log p : la surprise d\'un « oui »', 'dash'], [pal.blue, 'h(p) : la surprise moyenne']]} />
        <Readout>
          Un événement rare surprend beaucoup mais arrive rarement : l'entropie est maximale ({fr(top, 3)} {unit}) pour p = 0,5 et nulle quand l'issue est certaine.
        </Readout>
      </Controls>
    </div>
  );
}

/** Information theory: entropy, cross-entropy, KL, Huffman codes, mutual information. */
export default function Information() {
  const [tab, setTab] = useState<'kl' | 'mi' | 'bin'>('kl');
  const [unit, setUnit] = useState<Unit>('bits');
  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <Seg value={tab} onChange={setTab} options={[['kl', 'Entropie, cross-entropy, KL'], ['mi', 'Information mutuelle'], ['bin', 'Surprise et entropie binaire']]} />
        <Seg value={unit} onChange={setUnit} options={[['bits', 'bits (log₂)'], ['nats', 'nats (ln)']]} />
      </div>
      {tab === 'kl' ? <EntropyTab unit={unit} /> : tab === 'mi' ? <MutualTab unit={unit} /> : <BinaryTab unit={unit} />}
    </div>
  );
}
