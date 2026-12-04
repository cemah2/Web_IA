import { useState } from 'react';
import { Controls, Legend, Readout, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

/** Rotary position embedding: each pair of coordinates turns by m·θᵢ; the score q·k depends only on the gap n − m. */
export default function RoPE() {
  const pal = usePalette();
  const [m, setM] = useState(3);
  const [n, setN] = useState(7);
  const [base, setBase] = useState(10000);
  const [d, setD] = useState(16);
  const thetas = Array.from({ length: d / 2 }, (_, i) => base ** (-(2 * i) / d));
  const q = Array.from({ length: d / 2 }, (_, i) => [Math.cos(i * 1.3 + 0.4), Math.sin(i * 1.3 + 0.4)]);
  const k = Array.from({ length: d / 2 }, (_, i) => [Math.cos(i * 0.7 - 0.2), Math.sin(i * 0.7 - 0.2)]);
  const rot = (v: number[], a: number) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
  const score = (pm: number, pn: number) => q.reduce((s, qi, i) => { const a = rot(qi, pm * thetas[i]), b = rot(k[i], pn * thetas[i]); return s + a[0] * b[0] + a[1] * b[1]; }, 0);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    // clocks: one per frequency pair
    const nc = Math.min(8, d / 2), cw = W / nc, R = Math.min(cw * 0.36, 46), cy = 70;
    for (let i = 0; i < nc; i++) {
      const cx = cw * i + cw / 2;
      ctx.strokeStyle = pal.rule2; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
      const a = rot(q[i], m * thetas[i]), b = rot(k[i], n * thetas[i]);
      for (const [v, c] of [[a, pal.orange], [b, pal.blue]] as const) { ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + v[0] * R, cy - v[1] * R); ctx.stroke(); }
      ctx.fillStyle = pal.ink2; ctx.font = '11px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`θ${i + 1} = ${thetas[i] < 0.01 ? thetas[i].toExponential(0).replace('.', ',') : fr(thetas[i], 2)}`, cx, cy + R + 16);
    }
    ctx.save(); ctx.translate(0, cy + R + 30);
    const gaps = Array.from({ length: 81 }, (_, i) => i - 40);
    const sc = gaps.map((g) => score(10, 10 + g));
    const pl = new Plot(ctx, W, H - (cy + R + 30), pal, [-40, 40], [Math.min(...sc) - 0.5, Math.max(...sc) + 0.5], [40, 12, 10, 24]);
    pl.axes({ xlabel: 'écart de positions n − m', ylabel: 'score q·k' });
    pl.line(gaps, sc, pal.violet, 2.5);
    pl.line(gaps, gaps.map((g) => score(25, 25 + g)), pal.aqua, 1.5, [5, 4]);
    pl.vline(n - m, pal.ink, 1.5);
    pl.dot(n - m, score(m, n), pal.orange, 6, '#fff');
    ctx.restore();
  }, [pal, m, n, base, d]);
  return (
    <div className="lab-grid">
      <Stage height={480} overlay={<>Chaque horloge est une paire de coordonnées : q tourne de m·θ, k de n·θ</>}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Encodage de position par rotation" />
      </Stage>
      <Controls>
        <Slider label="Position m de la requête" value={m} min={0} max={60} step={1} onChange={(v) => setM(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Position n de la clé" value={n} min={0} max={60} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Base des fréquences" value={Math.log10(base)} min={1} max={5} step={0.1} onChange={(v) => setBase(Math.round(10 ** v))} format={() => String(base)} />
        <Slider label="Dimension d" value={d} min={4} max={32} step={4} onChange={(v) => setD(Math.round(v))} format={(v) => String(v)} />
        <Legend items={[[pal.orange, 'q tourné'], [pal.blue, 'k tourné'], [pal.violet, 'score selon l\'écart (m = 10)'], [pal.aqua, 'même courbe pour m = 25', 'dash']]} />
        <Readout>
          score(m, n) = <b>{fr(score(m, n), 3)}</b><br />
          décale m et n du même nombre : le score ne change pas, il ne dépend que de n − m = <b>{n - m}</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Les premières paires tournent vite (positions proches), les dernières lentement (positions lointaines) : comme les aiguilles d'une horloge à plusieurs vitesses.</p>
      </Controls>
    </div>
  );
}
