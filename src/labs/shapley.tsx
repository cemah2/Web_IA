import { useMemo, useState } from 'react';
import { Controls, Legend, Readout, Select, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';

type V3 = [number, number, number];
const MODELS: Record<string, { label: string; f: (x: V3) => number }> = {
  additif: { label: 'additif : 2 x₁ + x₂ − 1,5 x₃', f: ([a, b, c]) => 2 * a + b - 1.5 * c },
  interaction: { label: 'interaction : 3 x₁ x₂ + x₃', f: ([a, b, c]) => 3 * a * b + c },
  maximum: { label: 'maximum : 3 max(x₁, x₂) + x₃', f: ([a, b, c]) => 3 * Math.max(a, b) + c },
  seuil: { label: 'arbre : 4 si x₁ > 0,5 et x₂ > 0,5, plus x₃', f: ([a, b, c]) => (a > 0.5 && b > 0.5 ? 4 : 0) + c },
};
const NAMES = ['x₁', 'x₂', 'x₃'];
const SUBSETS = [0, 1, 2, 4, 3, 5, 6, 7]; // bit masks, ordered by size
const ORDERS: number[][] = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const size = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);
const label = (m: number) => (m === 0 ? '∅' : '{' + [0, 1, 2].filter((i) => m & (1 << i)).map((i) => NAMES[i]).join(', ') + '}');

/** Shapley values of a three-feature model, coalition by coalition, against integrated gradients. */
export default function Shapley() {
  const pal = usePalette();
  const [mk, setMk] = useState('interaction');
  const [x, setX] = useState<V3>([0.9, 0.7, 0.4]);
  const [r, setR] = useState<V3>([0, 0, 0]);
  const [order, setOrder] = useState(0);
  const f = MODELS[mk].f;
  const v = (m: number) => f([0, 1, 2].map((i) => (m & (1 << i) ? x[i] : r[i])) as V3);
  const res = useMemo(() => {
    const val = Array.from({ length: 8 }, (_, m) => v(m));
    const contrib = ORDERS.map((o) => { const c = [0, 0, 0]; let m = 0; for (const i of o) { c[i] = val[m | (1 << i)] - val[m]; m |= 1 << i; } return c; });
    const phi = [0, 1, 2].map((i) => contrib.reduce((s, c) => s + c[i], 0) / 6);
    // integrated gradients: straight path from r to x, gradient by central differences, midpoint rule
    const ig = [0, 0, 0], K = 400, h = 1e-4;
    for (let k = 0; k < K; k++) {
      const t = (k + 0.5) / K;
      const p = [0, 1, 2].map((i) => r[i] + t * (x[i] - r[i])) as V3;
      for (let i = 0; i < 3; i++) {
        const a = p.slice() as V3, b = p.slice() as V3; a[i] += h; b[i] -= h;
        ig[i] += ((f(a) - f(b)) / (2 * h)) * (x[i] - r[i]) / K;
      }
    }
    return { val, contrib, phi, ig };
  }, [mk, x, r]);
  const cols = [pal.blue, pal.orange, pal.aqua];
  useChallenge('nul', [0, 1, 2].some((i) => Math.abs(res.phi[i]) < 1e-3 && Math.abs(x[i] - r[i]) > 0.1));
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const wide = W > 680, w1 = wide ? W * 0.56 : W, h1 = wide ? H : H * 0.55;
    // lattice of coalitions
    const levels = [[0], [1, 2, 4], [3, 5, 6], [7]];
    const pos = new Map<number, [number, number]>();
    levels.forEach((lv, li) => lv.forEach((m, k) => pos.set(m, [w1 * ((k + 1) / (lv.length + 1)), h1 - 40 - (li * (h1 - 80)) / 3])));
    const path = new Set<string>();
    { let m = 0; for (const i of ORDERS[order]) { path.add(`${m}-${m | (1 << i)}`); m |= 1 << i; } }
    ctx.font = '12px "Atkinson Hyperlegible Next", system-ui, sans-serif';
    for (const m of SUBSETS) for (let i = 0; i < 3; i++) {
      if (m & (1 << i)) continue;
      const m2 = m | (1 << i), [ax, ay] = pos.get(m)!, [bx, by] = pos.get(m2)!;
      const on = path.has(`${m}-${m2}`);
      ctx.strokeStyle = cols[i]; ctx.globalAlpha = on ? 1 : 0.35; ctx.lineWidth = on ? 4 : 1.6;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.globalAlpha = 1;
      const d = res.val[m2] - res.val[m];
      ctx.fillStyle = on ? pal.ink : pal.ink3; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tt = 0.28 + 0.22 * i, tx = ax + (bx - ax) * tt, ty = ay + (by - ay) * tt;
      ctx.fillStyle = pal.stage; ctx.globalAlpha = 0.85; ctx.fillRect(tx - 20, ty - 8, 40, 16); ctx.globalAlpha = 1;
      ctx.fillStyle = on ? cols[i] : pal.ink3; ctx.font = `${on ? '700 ' : ''}11.5px "Atkinson Hyperlegible Next", system-ui, sans-serif`;
      ctx.fillText((d >= 0 ? '+' : '−') + fr(Math.abs(d), 2), tx, ty);
    }
    for (const m of SUBSETS) {
      const [px, py] = pos.get(m)!;
      ctx.fillStyle = pal.paper; ctx.strokeStyle = pal.ink; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(px - 46, py - 19, 92, 38, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = pal.ink2; ctx.font = '11px "Atkinson Hyperlegible Next", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(label(m), px, py);
      ctx.fillStyle = pal.ink; ctx.font = '700 13px "Atkinson Hyperlegible Next", system-ui, sans-serif'; ctx.textBaseline = 'top';
      ctx.fillText(`v = ${fr(res.val[m], 2)}`, px, py + 1);
    }
    ctx.fillStyle = pal.ink2; ctx.font = '12px "Atkinson Hyperlegible Next", system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('v(S) : le modèle avec les variables de S à leur valeur, les autres à la référence', 8, 6);
    // waterfall
    ctx.save(); if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const W2 = wide ? W - w1 : W, H2 = wide ? H : H - h1;
    const steps: number[] = [res.val[0]];
    res.phi.forEach((p) => steps.push(steps[steps.length - 1] + p));
    const stepsIG: number[] = [res.val[0]];
    res.ig.forEach((p) => stepsIG.push(stepsIG[stepsIG.length - 1] + p));
    const all = [...steps, ...stepsIG, res.val[7]];
    const lo = Math.min(0, ...all) - 0.3, hi = Math.max(...all) + 0.3;
    const L = 46, R = 14, T = 30, B = 40;
    const Y = (v: number) => T + ((hi - v) / (hi - lo)) * (H2 - T - B);
    const colW = (W2 - L - R) / 5;
    const X = (k: number) => L + colW * (k + 0.5);
    ctx.strokeStyle = pal.rule; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(L, Y(0)); ctx.lineTo(W2 - R, Y(0)); ctx.stroke();
    ctx.fillStyle = pal.ink3; ctx.globalAlpha = 0.6;
    ctx.fillRect(X(0) - colW * 0.3, Math.min(Y(res.val[0]), Y(0)), colW * 0.6, Math.abs(Y(res.val[0]) - Y(0)) || 1);
    ctx.fillRect(X(4) - colW * 0.3, Math.min(Y(res.val[7]), Y(0)), colW * 0.6, Math.abs(Y(res.val[7]) - Y(0)) || 1);
    ctx.globalAlpha = 1;
    for (let i = 0; i < 3; i++) {
      const a = steps[i], b = steps[i + 1], c = stepsIG[i], d = stepsIG[i + 1];
      ctx.fillStyle = cols[i]; ctx.globalAlpha = 0.9;
      ctx.fillRect(X(i + 1) - colW * 0.36, Math.min(Y(a), Y(b)), colW * 0.34, Math.max(2, Math.abs(Y(a) - Y(b))));
      ctx.globalAlpha = 0.35;
      ctx.fillRect(X(i + 1) + colW * 0.02, Math.min(Y(c), Y(d)), colW * 0.34, Math.max(2, Math.abs(Y(c) - Y(d))));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = cols[i]; ctx.lineWidth = 1.2; ctx.setLineDash([3, 2]);
      ctx.strokeRect(X(i + 1) + colW * 0.02, Math.min(Y(c), Y(d)), colW * 0.34, Math.max(2, Math.abs(Y(c) - Y(d)))); ctx.setLineDash([]);
    }
    ctx.font = '11.5px "Atkinson Hyperlegible Next", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = pal.ink2; ctx.textBaseline = 'top';
    ['f(référence)', 'φ₁', 'φ₂', 'φ₃', 'f(x)'].forEach((t, k) => ctx.fillText(t, X(k), H2 - B + 8));
    ctx.textBaseline = 'bottom'; ctx.fillStyle = pal.ink;
    ctx.fillText(fr(res.val[0], 2), X(0), Math.min(Y(res.val[0]), Y(0)) - 3);
    ctx.fillText(fr(res.val[7], 2), X(4), Math.min(Y(res.val[7]), Y(0)) - 3);
    res.phi.forEach((p, i) => ctx.fillText((p >= 0 ? '+' : '−') + fr(Math.abs(p), 2), X(i + 1) - colW * 0.19, Math.min(Y(steps[i]), Y(steps[i + 1])) - 3));
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = pal.ink2;
    ctx.fillText('pleins : Shapley ; hachurés : gradients intégrés', 8, 6);
    ctx.restore();
  }, [pal, res, order]);
  const setXi = (i: number, val: number) => setX((p) => p.map((q, k) => (k === i ? val : q)) as V3);
  const setRi = (i: number, val: number) => setR((p) => p.map((q, k) => (k === i ? val : q)) as V3);
  const sumPhi = res.phi.reduce((a, b) => a + b, 0), sumIG = res.ig.reduce((a, b) => a + b, 0), diff = res.val[7] - res.val[0];
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height={460}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Treillis des coalitions et cascade des valeurs de Shapley" /></Stage>
        <div className="table-wrap"><table className="small">
          <thead><tr><th>ordre d'arrivée</th>{NAMES.map((n, i) => <th key={n} style={{ color: cols[i] }}>apport de {n}</th>)}</tr></thead>
          <tbody>
            {ORDERS.map((o, k) => (
              <tr key={k} onClick={() => setOrder(k)} style={{ cursor: 'pointer', background: k === order ? 'var(--paper-2)' : undefined }}>
                <td>{o.map((i) => NAMES[i]).join(' → ')}</td>
                {res.contrib[k].map((c, i) => <td key={i}>{fr(c, 3)}</td>)}
              </tr>
            ))}
            <tr><td><b>moyenne = Shapley</b></td>{res.phi.map((p, i) => <td key={i}><b>{fr(p, 3)}</b></td>)}</tr>
            <tr><td>gradients intégrés</td>{res.ig.map((p, i) => <td key={i}>{fr(p, 3)}</td>)}</tr>
          </tbody>
        </table></div>
      </div>
      <Controls>
        <Select label="Modèle f" value={mk} onChange={setMk} options={Object.entries(MODELS).map(([k, m]) => [k, m.label] as [string, string])} />
        <h3>Le point x à expliquer</h3>
        {[0, 1, 2].map((i) => <Slider key={i} label={<span style={{ color: cols[i] }}>{NAMES[i]}</span>} value={x[i]} min={0} max={1} step={0.01} onChange={(v) => setXi(i, v)} />)}
        <h3>La référence r (les variables « absentes »)</h3>
        {[0, 1, 2].map((i) => <Slider key={i} label={`r${'₁₂₃'[i]}`} value={r[i]} min={0} max={1} step={0.01} onChange={(v) => setRi(i, v)} />)}
        <Legend items={[[cols[0], 'x₁'], [cols[1], 'x₂'], [cols[2], 'x₃']]} />
        <p className="small muted" style={{ margin: 0 }}>Clique une ligne du tableau pour suivre cet ordre d'arrivée dans le treillis.</p>
        <Readout>
          f(x) − f(r) = <b>{fr(diff, 3)}</b><br />
          Σ φᵢ = <b>{fr(sumPhi, 3)}</b> : Shapley partage toujours tout l'écart.<br />
          Σ gradients intégrés = {fr(sumIG, 3)}{Math.abs(sumIG - diff) > 0.01 ? ' : ici, le compte n\'y est pas (f n\'est pas dérivable partout).' : '.'}
        </Readout>
      </Controls>
    </div>
  );
}
