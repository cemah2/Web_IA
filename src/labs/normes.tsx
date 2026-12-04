import { useState } from 'react';
import { Controls, Legend, Readout, Seg, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

type P = '1' | '2' | 'inf';
const ballPt = (p: P, t: number, th: number): [number, number] => {
  const c = Math.cos(th), s = Math.sin(th);
  if (p === '2') return [t * c, t * s];
  if (p === '1') { const k = t / (Math.abs(c) + Math.abs(s)); return [k * c, k * s]; }
  const k = t / Math.max(Math.abs(c), Math.abs(s)); return [k * c, k * s];
};
const pnorm = (p: P, w: number[]) => (p === '1' ? Math.abs(w[0]) + Math.abs(w[1]) : p === '2' ? Math.hypot(w[0], w[1]) : Math.max(Math.abs(w[0]), Math.abs(w[1])));

/** Ridge, Lasso and the unit balls: the constrained optimum is where the smallest contour of the loss touches the ball. */
export default function Normes() {
  const pal = usePalette();
  const [p, setP] = useState<P>('1');
  const [w0, setW0] = useState<[number, number]>([1.8, 0.9]);
  const [t, setT] = useState(1);
  const [ang, setAng] = useState(0.5);
  const [ecc, setEcc] = useState(3);
  const Q = (() => { const c = Math.cos(ang), s = Math.sin(ang); const a = 1, b = ecc; return [[a * c * c + b * s * s, (a - b) * c * s], [(a - b) * c * s, a * s * s + b * c * c]]; })();
  const loss = (w: number[]) => { const d = [w[0] - w0[0], w[1] - w0[1]]; return d[0] * (Q[0][0] * d[0] + Q[0][1] * d[1]) + d[1] * (Q[1][0] * d[0] + Q[1][1] * d[1]); };
  const solve = (tt: number): [number, number] => {
    if (pnorm(p, w0) <= tt) return [...w0];
    let best: [number, number] = [0, 0], bl = Infinity;
    for (let i = 0; i < 2000; i++) { const q = ballPt(p, tt, (i / 2000) * Math.PI * 2); const l = loss(q); if (l < bl) { bl = l; best = q; } }
    return best;
  };
  const sol = solve(t);
  const path = Array.from({ length: 60 }, (_, i) => solve((pnorm(p, w0) * i) / 59));
  const ref = useCanvas((ctx, W, H) => {
    const S = 3;
    const pl = new Plot(ctx, W, H, pal, [-S * (W / H), S * (W / H)], [-S, S], [36, 12, 12, 26]);
    pl.clear(); pl.axes({ xlabel: 'w₁', ylabel: 'w₂' });
    // contours of the loss
    const levels = [0.05, 0.2, 0.5, 1, 2, 3.5, 5.5, 8];
    for (const L of levels) {
      ctx.strokeStyle = pal.blue; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.3; ctx.beginPath();
      // ellipse: (w − w0)ᵀ Q (w − w0) = L, param via eigenvectors of Q
      const c = Math.cos(ang), s = Math.sin(ang);
      for (let i = 0; i <= 120; i++) {
        const th = (i / 120) * Math.PI * 2;
        const a = Math.sqrt(L / 1) * Math.cos(th), b = Math.sqrt(L / ecc) * Math.sin(th);
        const x = w0[0] + a * c - b * s, y = w0[1] + a * s + b * c;
        if (i === 0) ctx.moveTo(pl.X(x), pl.Y(y)); else ctx.lineTo(pl.X(x), pl.Y(y));
      }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    // ball
    ctx.fillStyle = pal.yellow; ctx.globalAlpha = 0.22; ctx.beginPath();
    for (let i = 0; i <= 200; i++) { const q = ballPt(p, t, (i / 200) * Math.PI * 2); if (i === 0) ctx.moveTo(pl.X(q[0]), pl.Y(q[1])); else ctx.lineTo(pl.X(q[0]), pl.Y(q[1])); }
    ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = pal.yellow; ctx.lineWidth = 2.5; ctx.stroke();
    // solution path
    pl.line(path.map((q) => q[0]), path.map((q) => q[1]), pal.aqua, 2.5, [5, 4]);
    // touching contour
    const Ls = loss(sol);
    if (Ls > 1e-6) {
      ctx.strokeStyle = pal.orange; ctx.lineWidth = 2; ctx.beginPath();
      const c = Math.cos(ang), s = Math.sin(ang);
      for (let i = 0; i <= 160; i++) { const th = (i / 160) * Math.PI * 2; const a = Math.sqrt(Ls) * Math.cos(th), b = Math.sqrt(Ls / ecc) * Math.sin(th); const x = w0[0] + a * c - b * s, y = w0[1] + a * s + b * c; if (i === 0) ctx.moveTo(pl.X(x), pl.Y(y)); else ctx.lineTo(pl.X(x), pl.Y(y)); }
      ctx.stroke();
    }
    pl.dot(w0[0], w0[1], pal.blue, 6, '#fff'); pl.text('ŵ sans pénalité', w0[0] + 0.12, w0[1] + 0.15, pal.ink2);
    pl.dot(sol[0], sol[1], pal.orange, 7, '#fff'); pl.text('solution', sol[0] + 0.12, sol[1] - 0.18, pal.orange, 'left', 'middle', 12, true);
  }, [pal, p, w0, t, ang, ecc]);
  const sparse = Math.abs(sol[0]) < 1e-3 || Math.abs(sol[1]) < 1e-3;
  return (
    <div className="lab-grid">
      <Stage height={540} overlay={<>Contours de la loss (bleu), boule ‖w‖{p === 'inf' ? '∞' : p} ≤ t (jaune)</>} hint="Clique pour déplacer l'optimum sans pénalité">
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }}
          onClick={(e) => { const r = (e.target as HTMLCanvasElement).getBoundingClientRect(); const W = r.width, H = r.height, S = 3; const x = -S * (W / H) + ((e.clientX - r.left - 36) / (W - 48)) * 2 * S * (W / H); const y = S - ((e.clientY - r.top - 12) / (H - 38)) * 2 * S; setW0([x, y]); }} aria-label="Contours de la loss et boule de contrainte" />
      </Stage>
      <Controls>
        <Seg label="Pénalité" value={p} options={[['1', 'L1 (Lasso)'], ['2', 'L2 (Ridge)'], ['inf', 'L∞']]} onChange={setP} />
        <Slider label="Rayon t de la boule (moins de régularisation →)" value={t} min={0.05} max={3} onChange={setT} />
        <Slider label="Orientation de la loss" value={ang} min={0} max={Math.PI} onChange={setAng} />
        <Slider label="Allongement de la loss" value={ecc} min={1} max={10} onChange={setEcc} />
        <Slider label="ŵ₁" value={w0[0]} min={-3} max={3} onChange={(v) => setW0([v, w0[1]])} />
        <Slider label="ŵ₂" value={w0[1]} min={-3} max={3} onChange={(v) => setW0([w0[0], v])} />
        <Legend items={[[pal.aqua, 'chemin de la solution quand t varie', 'dash'], [pal.orange, 'contour qui touche la boule']]} />
        <Readout>
          solution : w = (<b>{fr(sol[0])}</b> ; <b>{fr(sol[1])}</b>)<br />
          {sparse ? <b style={{ color: pal.orange }}>un coefficient vaut exactement 0 : solution creuse</b> : 'les deux coefficients sont non nuls'}
        </Readout>
      </Controls>
    </div>
  );
}
